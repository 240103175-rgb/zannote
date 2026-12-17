from __future__ import annotations

import hashlib
import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import structlog
from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import SessionDep, SettingsDep, UserDep
from app.core.config import Settings
from app.integrations import polar
from app.models import AppUser, Payment, Plan, Subscription, WebhookEvent
from app.schemas import (
    CheckoutIn,
    CheckoutOut,
    FakePaymentIn,
    PaymentOut,
    PlanList,
    PlanOut,
    SubscriptionOut,
    UsageOut,
    WebhookAck,
)
from app.services import quota

router = APIRouter(prefix="/v1", tags=["billing"])
log = structlog.get_logger()
ACTIVE = {"active", "trialing"}


@router.get("/billing/usage", response_model=UsageOut, operation_id="getUsage")
async def usage(user: UserDep, session: SessionDep) -> UsageOut:
    plan = await quota.plan_of(session, user.id)
    limits = (await quota.plan_table(session))[plan]
    return UsageOut(
        plan=plan,
        period=quota.period_now(),
        questions_used=await quota.questions_used(session, user.id),
        questions_limit=limits["questions"],
        notebooks_used=await quota.owned_notebooks(session, user.id),
        notebooks_limit=limits["notebooks"],
        reviews_used=await quota.reviews_used(session, user.id),
        reviews_limit=limits["reviews"],
    )


@router.get("/billing/plans", response_model=PlanList, operation_id="listPlans")
async def plans(session: SessionDep) -> PlanList:
    """Public price list: what each plan costs and what it includes (admin-editable, #265)."""
    table = await quota.plan_table(session)
    return PlanList(items=[PlanOut(plan=p, **table[p]) for p in Plan])


async def _subscription_out(
    session: AsyncSession, settings: Settings, user_id: uuid.UUID
) -> SubscriptionOut:
    sub = await session.get(Subscription, user_id)
    plan = await quota.plan_of(session, user_id)
    rows = await session.scalars(
        select(Payment)
        .where(Payment.user_id == user_id)
        .order_by(Payment.created_at.desc())
        .limit(24)
    )
    return SubscriptionOut(
        plan=plan,
        status=sub.status if sub and plan != Plan.free else "none",
        current_period_end=sub.current_period_end if sub and plan != Plan.free else None,
        cancel_at_period_end=bool(sub and plan != Plan.free and sub.cancel_at_period_end),
        payment_mode=settings.polar_mode,
        payments_ready=polar.ready(settings),
        payments=[PaymentOut.model_validate(p) for p in rows],
    )


@router.get("/billing/subscription", response_model=SubscriptionOut, operation_id="getSubscription")
async def subscription(
    user: UserDep, session: SessionDep, settings: SettingsDep
) -> SubscriptionOut:
    return await _subscription_out(session, settings, user.id)


@router.post(
    "/billing/fake-checkout/confirm",
    response_model=SubscriptionOut,
    operation_id="confirmFakeCheckout",
)
async def confirm_fake_checkout(
    body: FakePaymentIn, user: UserDep, session: SessionDep, settings: SettingsDep
) -> SubscriptionOut:
    """Test-mode payment (ZN_POLAR_MODE=fake only): activates the plan for 30 days, no charge."""
    if settings.polar_mode != "fake":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    plan = Plan(body.plan)
    values = {
        "user_id": user.id,
        "plan": plan,
        "status": "active",
        "cancel_at_period_end": False,
        "current_period_end": datetime.now(UTC) + timedelta(days=30),
    }
    await session.execute(
        insert(Subscription)
        .values(**values)
        .on_conflict_do_update(
            index_elements=[Subscription.user_id],
            set_={k: v for k, v in values.items() if k != "user_id"},
        )
    )
    session.add(
        Payment(
            user_id=user.id,
            plan=plan,
            amount_kzt=(await quota.plan_table(session))[plan]["price_kzt"],
            status="paid",
            provider="fake",
            card_last4=body.card_last4,
        )
    )
    await session.commit()
    log.info("fake_payment", plan=plan.value)
    return await _subscription_out(session, settings, user.id)


async def _set_cancel(
    session: AsyncSession, settings: Settings, user_id: uuid.UUID, cancel: bool
) -> SubscriptionOut:
    sub = await session.get(Subscription, user_id)
    if sub is None or await quota.plan_of(session, user_id) == Plan.free:
        raise HTTPException(status.HTTP_409_CONFLICT, "no_active_subscription")
    if settings.polar_mode != "fake" and sub.polar_subscription_id:
        await polar.cancel_subscription(settings, sub.polar_subscription_id, cancel=cancel)
    sub.cancel_at_period_end = cancel
    await session.commit()
    return await _subscription_out(session, settings, user_id)


@router.post("/billing/cancel", response_model=SubscriptionOut, operation_id="cancelSubscription")
async def cancel(user: UserDep, session: SessionDep, settings: SettingsDep) -> SubscriptionOut:
    """Stop renewal. The plan keeps working until the end of the paid period."""
    return await _set_cancel(session, settings, user.id, True)


@router.post("/billing/resume", response_model=SubscriptionOut, operation_id="resumeSubscription")
async def resume(user: UserDep, session: SessionDep, settings: SettingsDep) -> SubscriptionOut:
    """Undo a cancellation before the period ends."""
    return await _set_cancel(session, settings, user.id, False)


@router.post("/billing/checkout", response_model=CheckoutOut, operation_id="createCheckout")
async def checkout(body: CheckoutIn, user: UserDep, settings: SettingsDep) -> CheckoutOut:
    """Hosted checkout URL. The plan changes only on a signed Polar webhook, never on return."""
    log.info("checkout_intent", plan=body.plan.value, utm_source=body.utm_source)
    if not polar.ready(settings):
        # say so plainly instead of calling Polar with an empty token and answering 500 (#292)
        log.warning("checkout_not_configured", mode=settings.polar_mode)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "payments_not_configured")
    try:
        url = await polar.create_checkout(
            settings,
            plan=body.plan,
            user_id=str(user.id),
            email=user.email,
            utm_source=body.utm_source,
        )
    except polar.PolarRejectedError as exc:
        log.error(
            "checkout_rejected", status=exc.status, mode=settings.polar_mode, reasons=exc.reasons
        )
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "polar_rejected") from exc
    return CheckoutOut(checkout_url=url)


async def apply_subscription_event(
    session: AsyncSession, settings: Settings, event_type: str, data: dict[str, Any]
) -> None:
    user_id = (data.get("metadata") or {}).get("user_id")
    plan = polar.plan_for_product(settings, str(data.get("product_id", "")))
    if not user_id or plan is None or await session.get(AppUser, uuid.UUID(user_id)) is None:
        log.warning("polar_event_unmapped", event_type=event_type)
        return
    sub_status = str(data.get("status", "active"))
    if event_type in {"subscription.revoked", "subscription.canceled"} and sub_status not in ACTIVE:
        plan = Plan.free
    period_end = data.get("current_period_end")
    values = {
        "user_id": uuid.UUID(user_id),
        "plan": plan,
        "status": sub_status,
        "polar_subscription_id": data.get("id"),
        "current_period_end": datetime.fromisoformat(period_end) if period_end else None,
        "cancel_at_period_end": bool(data.get("cancel_at_period_end", False)),
        # Polar sends modified_at: null for a never-modified subscription (typically in
        # subscription.created); created_at is then its version, so a late retry stays older (#429)
        "polar_modified_at": _parse_time(data.get("modified_at") or data.get("created_at")),
    }
    stmt = insert(Subscription).values(**values)
    stored = Subscription.polar_modified_at
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=[Subscription.user_id],
            set_={k: v for k, v in values.items() if k != "user_id"},
            # Polar does not guarantee delivery order: an event older than the one already
            # applied is recorded (idempotency row) but must not roll the plan back.
            where=or_(
                stored.is_(None),
                stmt.excluded.polar_modified_at.is_(None),
                stored <= stmt.excluded.polar_modified_at,
            ),
        )
    )


def _parse_time(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value))
    except ValueError:
        return None


@router.post(
    "/webhooks/polar", response_model=WebhookAck, operation_id="polarWebhook", tags=["webhooks"]
)
async def polar_webhook(request: Request, session: SessionDep, settings: SettingsDep) -> WebhookAck:
    body = await request.body()
    headers = {k.lower(): v for k, v in request.headers.items()}
    if not polar.verify_webhook(settings, headers, body):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "bad_signature")
    event = json.loads(body)
    inserted = await session.execute(
        insert(WebhookEvent)
        .values(
            provider="polar",
            event_id=headers["webhook-id"],
            payload_sha256=hashlib.sha256(body).hexdigest(),
        )
        .on_conflict_do_nothing()
        .returning(WebhookEvent.event_id)
    )
    if inserted.first() is None:
        return WebhookAck(duplicate=True)
    if str(event.get("type", "")).startswith("subscription."):
        await apply_subscription_event(session, settings, event["type"], event.get("data", {}))
    await session.commit()  # idempotency row and side effect in one transaction (invariant #5)
    return WebhookAck()
