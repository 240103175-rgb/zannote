from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Notebook, Plan, SiteSetting, Subscription, UsageCounter

LIMITS: dict[Plan, dict[str, int]] = {
    Plan.free: {"questions": 50, "notebooks": 3, "reviews": 3},
    Plan.pro: {"questions": 1000, "notebooks": 50, "reviews": 50},
    Plan.team: {"questions": 5000, "notebooks": 200, "reviews": 300},
}


# monthly price in tenge (shown on the pricing page, charged by checkout)
PRICES_KZT: dict[Plan, int] = {Plan.free: 0, Plan.pro: 3990, Plan.team: 14990}

PLANS_KEY = "plans"  # site_setting key; the admin's overrides of the defaults above (#265)
FIELDS = ("price_kzt", "questions", "notebooks", "reviews")


async def plan_table(session: AsyncSession) -> dict[Plan, dict[str, int]]:
    """Effective price and limits per plan: code defaults, overridden by the admin's values."""
    row = await session.get(SiteSetting, PLANS_KEY)
    saved: dict[str, dict[str, int]] = row.value if row else {}
    out: dict[Plan, dict[str, int]] = {}
    for p in Plan:
        base = {"price_kzt": PRICES_KZT[p], **LIMITS[p]}
        override = saved.get(p.value, {})
        out[p] = {k: int(override.get(k, base[k])) for k in FIELDS}
    return out


def period_now() -> str:
    return datetime.now(UTC).strftime("%Y%m")


async def plan_of(session: AsyncSession, user_id: uuid.UUID) -> Plan:
    sub = await session.get(Subscription, user_id)
    if sub is None or sub.status not in {"active", "trialing"}:
        return Plan.free
    # a cancelled subscription keeps working until the paid period ends
    if (
        sub.cancel_at_period_end
        and sub.current_period_end is not None
        and sub.current_period_end <= datetime.now(UTC)
    ):
        return Plan.free
    return sub.plan


async def _consume(session: AsyncSession, user_id: uuid.UUID, kind: str) -> None:
    """Atomic check-and-increment in the caller's transaction (invariant #4)."""
    plan = await plan_of(session, user_id)
    limit = (await plan_table(session))[plan][kind]
    period = period_now()
    await session.execute(
        insert(UsageCounter)
        .values(user_id=user_id, period=period, questions=0, reviews=0)
        .on_conflict_do_nothing()
    )
    row = await session.execute(
        select(UsageCounter)
        .where(UsageCounter.user_id == user_id, UsageCounter.period == period)
        .with_for_update()
    )
    counter = row.scalar_one()
    if getattr(counter, kind) >= limit:
        code = "question_quota_exceeded" if kind == "questions" else "review_quota_exceeded"
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, code)
    setattr(counter, kind, getattr(counter, kind) + 1)


async def consume_question(session: AsyncSession, user_id: uuid.UUID) -> None:
    await _consume(session, user_id, "questions")


async def consume_review(session: AsyncSession, user_id: uuid.UUID) -> None:
    """One contract review = one unit, regardless of clause count (clauses are capped)."""
    await _consume(session, user_id, "reviews")


async def refund_question(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Give back the unit of a question the model never answered (#307), in the caller's
    transaction, so it is refunded only if the answer is stored."""
    counter = await session.get(UsageCounter, (user_id, period_now()), with_for_update=True)
    if counter is not None and counter.questions > 0:
        counter.questions -= 1


async def refund_review(session: AsyncSession, user_id: uuid.UUID, period: str) -> None:
    """Give back the unit of a review that produced no result (LLM outage, dead worker)."""
    counter = await session.get(UsageCounter, (user_id, period), with_for_update=True)
    if counter is not None and counter.reviews > 0:
        counter.reviews -= 1


async def questions_used(session: AsyncSession, user_id: uuid.UUID) -> int:
    c = await session.get(UsageCounter, (user_id, period_now()))
    return c.questions if c else 0


async def reviews_used(session: AsyncSession, user_id: uuid.UUID) -> int:
    c = await session.get(UsageCounter, (user_id, period_now()))
    return c.reviews if c else 0


async def owned_notebooks(session: AsyncSession, user_id: uuid.UUID) -> int:
    n = await session.scalar(
        select(func.count())
        .select_from(Notebook)
        .where(Notebook.owner_id == user_id, Notebook.deleted_at.is_(None))
    )
    return int(n or 0)


async def check_notebook_quota(session: AsyncSession, user_id: uuid.UUID) -> None:
    plan = await plan_of(session, user_id)
    if await owned_notebooks(session, user_id) >= (await plan_table(session))[plan]["notebooks"]:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "notebook_quota_exceeded")
