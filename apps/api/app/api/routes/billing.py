from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime
from typing import Any

import structlog
from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import SessionDep, SettingsDep, UserDep
from app.core.config import Settings
from app.integrations import polar
from app.models import AppUser, Plan, Subscription, WebhookEvent
from app.schemas import CheckoutIn, CheckoutOut, UsageOut, WebhookAck
from app.services import quota

router = APIRouter(prefix="/v1", tags=["billing"])
log = structlog.get_logger()
ACTIVE = {"active", "trialing"}


@router.get("/billing/usage", response_model=UsageOut, operation_id="getUsage")
async def usage(user: UserDep, session: SessionDep) -> UsageOut:
    plan = await quota.plan_of(session, user.id)
    return UsageOut(
        plan=plan,
        period=quota.period_now(),
        questions_used=await quota.questions_used(session, user.id),
        questions_limit=quota.LIMITS[plan]["questions"],
        notebooks_used=await quota.owned_notebooks(session, user.id),
        notebooks_limit=quota.LIMITS[plan]["notebooks"],
        reviews_used=await quota.reviews_used(session, user.id),
        reviews_limit=quota.LIMITS[plan]["reviews"],
    )


@router.post("/billing/checkout", response_model=CheckoutOut, operation_id="createCheckout")
async def checkout(body: CheckoutIn, user: UserDep, settings: SettingsDep) -> CheckoutOut:
    log.info("checkout_intent", plan=body.plan.value, utm_source=body.utm_source)
    url = await polar.create_checkout(
        settings, plan=body.plan, user_id=str(user.id), email=user.email, utm_source=body.utm_source
    )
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
    }
    await session.execute(
        insert(Subscription)
        .values(**values)
        .on_conflict_do_update(
            index_elements=[Subscription.user_id],
            set_={k: v for k, v in values.items() if k != "user_id"},
        )
    )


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
