"""Admin area (#265): who is an admin, product counts, editable landing texts.

Admins are listed in `ZN_ADMINS` (server config, account ids or emails): there is no admin
password or code that could leak. Stats are counts only — never document text or emails
(AGENTS.md rule 7).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models import (
    Answer,
    AppUser,
    ContractReview,
    Notebook,
    Question,
    SiteSetting,
    Source,
    Subscription,
)
from app.services.library import LIBRARY_NOTEBOOK_ID, LIBRARY_USER_ID

LANDING_KEY = "landing"
# editable landing texts and their max length; the web app holds the defaults
LANDING_FIELDS: dict[str, int] = {
    "announcement": 300,
    "hero_title": 200,
    "hero_accent": 200,
    "hero_lede": 600,
    "cta_label": 60,
    "cta_note": 200,
    "how_title": 120,
    "step1_title": 120,
    "step1_text": 400,
    "step2_title": 120,
    "step2_text": 400,
    "step3_title": 120,
    "step3_text": 400,
    "trust_quote": 300,
    "versus_title": 120,
    "versus_adilet": 500,
    "versus_us": 600,
}


def is_admin(settings: Settings, user: AppUser) -> bool:
    entries = {e.strip().lower() for e in settings.admins.split(",") if e.strip()}
    return str(user.id) in entries or user.email.lower() in entries


async def get_setting(session: AsyncSession, key: str) -> dict[str, Any]:
    row = await session.get(SiteSetting, key)
    return dict(row.value) if row else {}


async def put_setting(
    session: AsyncSession, key: str, value: dict[str, Any], user_id: uuid.UUID
) -> None:
    row = await session.get(SiteSetting, key)
    if row is None:
        session.add(SiteSetting(key=key, value=value, updated_by=user_id))
    else:
        row.value, row.updated_by = value, user_id
    await session.commit()


def clean_landing(values: dict[str, str]) -> dict[str, str]:
    """Known keys only; an empty value means "back to the default" and is not stored."""
    out = {}
    for k, v in values.items():
        if k not in LANDING_FIELDS:
            raise ValueError(f"unknown_field:{k}")
        v = v.strip()
        if len(v) > LANDING_FIELDS[k]:
            raise ValueError(f"too_long:{k}")
        if v:
            out[k] = v
    return out


async def _count(session: AsyncSession, stmt: Any) -> int:
    return int(await session.scalar(stmt) or 0)


async def stats(session: AsyncSession) -> dict[str, Any]:
    week = datetime.now(UTC) - timedelta(days=7)
    users = (
        select(func.count())
        .select_from(AppUser)
        .where(AppUser.deleted_at.is_(None), AppUser.id != LIBRARY_USER_ID)
    )
    user_sources = (
        select(func.count()).select_from(Source).where(Source.notebook_id != LIBRARY_NOTEBOOK_ID)
    )
    answers = dict(
        (s.value, int(n))
        for s, n in await session.execute(
            select(Answer.status, func.count()).group_by(Answer.status)
        )
    )
    reviews = dict(
        (s.value, int(n))
        for s, n in await session.execute(
            select(ContractReview.status, func.count()).group_by(ContractReview.status)
        )
    )
    paid = dict(
        (p.value, int(n))
        for p, n in await session.execute(
            select(Subscription.plan, func.count())
            .where(Subscription.status.in_(("active", "trialing")))
            .group_by(Subscription.plan)
        )
    )
    return {
        "users": await _count(session, users),
        "users_7d": await _count(session, users.where(AppUser.created_at >= week)),
        "notebooks": await _count(
            session,
            select(func.count())
            .select_from(Notebook)
            .where(Notebook.deleted_at.is_(None), Notebook.id != LIBRARY_NOTEBOOK_ID),
        ),
        "sources": await _count(session, user_sources),
        "questions": await _count(session, select(func.count()).select_from(Question)),
        "questions_7d": await _count(
            session, select(func.count()).select_from(Question).where(Question.created_at >= week)
        ),
        "answers": answers,
        "reviews": reviews,
        "reviews_7d": await _count(
            session,
            select(func.count())
            .select_from(ContractReview)
            .where(ContractReview.created_at >= week),
        ),
        "paid_subscriptions": paid,
    }
