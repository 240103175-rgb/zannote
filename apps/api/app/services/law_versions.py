"""Verified historical versions of a law or an article (#407).

Only an admin records a version, from the official source with its URL and a note on where it was
taken from. Nothing here asks the model to rebuild an old text. With no rows the product says it
has only the current text and cannot tell which text applied on an earlier date.
"""

from __future__ import annotations

import hashlib
import uuid
from datetime import date
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LawVersion

FAR_FUTURE = date(9999, 12, 31)


class VersionOverlapError(ValueError):
    pass


async def list_versions(session: AsyncSession, slug: str) -> list[LawVersion]:
    rows = await session.execute(
        select(LawVersion)
        .where(LawVersion.slug == slug)
        .order_by(LawVersion.article_path.nulls_first(), LawVersion.effective_from)
    )
    return list(rows.scalars().all())


def _overlaps(a_from: date, a_to: date | None, b_from: date, b_to: date | None) -> bool:
    return a_from <= (b_to or FAR_FUTURE) and b_from <= (a_to or FAR_FUTURE)


async def add_version(
    session: AsyncSession, slug: str, values: dict[str, Any], user_id: uuid.UUID
) -> LawVersion:
    """Store one version; ranges of the same act or article must not overlap."""
    path = values.get("article_path")
    # Serialize writers per law: without the lock two concurrent admin requests can both pass the
    # overlap check and store overlapping ranges (differential review, #435). Released at commit.
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": f"law_version:{slug}"}
    )
    for v in await list_versions(session, slug):
        if v.article_path == path and _overlaps(
            v.effective_from, v.effective_to, values["effective_from"], values["effective_to"]
        ):
            raise VersionOverlapError("version_overlaps")
    row = LawVersion(
        slug=slug,
        text_sha256=hashlib.sha256(values["content"].encode()).hexdigest(),
        created_by=user_id,
        **values,
    )
    session.add(row)
    await session.flush()
    return row
