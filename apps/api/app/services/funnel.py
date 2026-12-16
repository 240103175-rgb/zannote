"""Acquisition funnel (#284): visit -> signup -> activated -> returned after 7 days, per source.

Counts only. Activated = the first real result: a cited answer or a finished contract review.
Admins (the team), deleted accounts and the library's system user are left out.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, case, func, literal_column, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models import (
    Answer,
    AnswerStatus,
    AppUser,
    ContractReview,
    Question,
    ReviewStatus,
    Visit,
)
from app.services.admin import is_admin
from app.services.library import LIBRARY_USER_ID

RETENTION = timedelta(days=7)
DIRECT = "direct"  # came without a UTM tag
UNTRACKED = "untracked"  # signed up before the funnel existed, or storage is blocked


async def record_visit(session: AsyncSession, visitor_id: uuid.UUID, **utm: str | None) -> None:
    """First touch wins: a repeated visit never rewrites where the person came from."""
    tags = {k: (v or "").strip().lower() or None for k, v in utm.items()}
    await session.execute(
        insert(Visit).values(id=visitor_id, **tags).on_conflict_do_nothing(index_elements=["id"])
    )
    await session.commit()


def _activated() -> ColumnElement[bool]:
    answered = (
        select(Question.id)
        .join(Answer, Answer.question_id == Question.id)
        .where(Question.user_id == AppUser.id, Answer.status == AnswerStatus.ok)
        .exists()
    )
    reviewed = (
        select(ContractReview.id)
        .where(ContractReview.user_id == AppUser.id, ContractReview.status == ReviewStatus.done)
        .exists()
    )
    return answered | reviewed


def _returned() -> ColumnElement[bool]:
    since = AppUser.created_at + RETENTION
    asked = select(Question.id).where(Question.user_id == AppUser.id, Question.created_at >= since)
    reviewed = select(ContractReview.id).where(
        ContractReview.user_id == AppUser.id, ContractReview.created_at >= since
    )
    return asked.exists() | reviewed.exists()


async def funnel(session: AsyncSession, settings: Settings) -> list[dict[str, Any]]:
    people = list(
        await session.scalars(
            select(AppUser).where(AppUser.deleted_at.is_(None), AppUser.id != LIBRARY_USER_ID)
        )
    )
    team = [u for u in people if is_admin(settings, u)]
    team_visits = [u.visitor_id for u in team if u.visitor_id]
    rows: dict[str, dict[str, int]] = defaultdict(
        lambda: {"visits": 0, "signups": 0, "activated": 0, "d7_eligible": 0, "d7_returned": 0}
    )
    # literals, not bind parameters: Postgres must see the same expression in SELECT and GROUP BY
    direct: ColumnElement[str] = literal_column(f"'{DIRECT}'")
    untracked: ColumnElement[str] = literal_column(f"'{UNTRACKED}'")
    source = func.coalesce(Visit.utm_source, direct)
    for name, n in await session.execute(
        select(source, func.count()).where(Visit.id.not_in(team_visits)).group_by(source)
    ):
        rows[name]["visits"] = int(n)

    old_enough = AppUser.created_at <= datetime.now(UTC) - RETENTION
    origin = case((Visit.id.is_(None), untracked), else_=source)
    for name, signups, activated, eligible, returned in await session.execute(
        select(
            origin,
            func.count(),
            func.count().filter(_activated()),
            func.count().filter(old_enough),
            func.count().filter(old_enough & _returned()),
        )
        .select_from(AppUser)
        .outerjoin(Visit, Visit.id == AppUser.visitor_id)
        .where(
            AppUser.deleted_at.is_(None),
            AppUser.id.not_in([LIBRARY_USER_ID, *(u.id for u in team)]),
        )
        .group_by(origin)
    ):
        rows[name].update(
            signups=int(signups),
            activated=int(activated),
            d7_eligible=int(eligible),
            d7_returned=int(returned),
        )
    return [
        {"source": name, **row}
        for name, row in sorted(rows.items(), key=lambda kv: (-kv[1]["visits"], kv[0]))
    ]
