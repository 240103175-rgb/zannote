from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Notebook, Plan, Subscription, UsageCounter

LIMITS: dict[Plan, dict[str, int]] = {
    Plan.free: {"questions": 50, "notebooks": 3},
    Plan.pro: {"questions": 1000, "notebooks": 50},
    Plan.team: {"questions": 5000, "notebooks": 200},
}


def period_now() -> str:
    return datetime.now(UTC).strftime("%Y%m")


async def plan_of(session: AsyncSession, user_id: uuid.UUID) -> Plan:
    sub = await session.get(Subscription, user_id)
    if sub is None or sub.status not in {"active", "trialing"}:
        return Plan.free
    return sub.plan


async def consume_question(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Atomic check-and-increment in the caller's transaction (invariant #4)."""
    plan = await plan_of(session, user_id)
    limit = LIMITS[plan]["questions"]
    period = period_now()
    await session.execute(
        insert(UsageCounter)
        .values(user_id=user_id, period=period, questions=0)
        .on_conflict_do_nothing()
    )
    row = await session.execute(
        select(UsageCounter)
        .where(UsageCounter.user_id == user_id, UsageCounter.period == period)
        .with_for_update()
    )
    counter = row.scalar_one()
    if counter.questions >= limit:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "question_quota_exceeded")
    counter.questions += 1


async def questions_used(session: AsyncSession, user_id: uuid.UUID) -> int:
    c = await session.get(UsageCounter, (user_id, period_now()))
    return c.questions if c else 0


async def owned_notebooks(session: AsyncSession, user_id: uuid.UUID) -> int:
    n = await session.scalar(
        select(func.count())
        .select_from(Notebook)
        .where(Notebook.owner_id == user_id, Notebook.deleted_at.is_(None))
    )
    return int(n or 0)


async def check_notebook_quota(session: AsyncSession, user_id: uuid.UUID) -> None:
    plan = await plan_of(session, user_id)
    if await owned_notebooks(session, user_id) >= LIMITS[plan]["notebooks"]:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "notebook_quota_exceeded")
