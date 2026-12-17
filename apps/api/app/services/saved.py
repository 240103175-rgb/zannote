"""Saved law articles (#294): a personal shelf of articles with notes.

The article text always comes from the library on the server; the client only names the law and
the article's position, so nobody can store invented "law text" under a real law's name.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import SavedArticle
from app.services.library import law_text

LIMIT = 500
EXCERPT = 400


class SavedNotFoundError(Exception):
    """No such saved article for this user (someone else's id looks the same)."""


class ArticleNotFoundError(Exception):
    """The law or the article position does not exist in the library."""


class SavedLimitError(Exception):
    pass


def _excerpt(text: str) -> str:
    flat = " ".join(text.split())
    return flat if len(flat) <= EXCERPT else flat[: EXCERPT - 1].rstrip() + "…"


async def list_saved(
    session: AsyncSession, user_id: uuid.UUID, slug: str | None = None, limit: int = LIMIT
) -> list[SavedArticle]:
    stmt = select(SavedArticle).where(SavedArticle.user_id == user_id)
    if slug:
        stmt = stmt.where(SavedArticle.law_slug == slug)
    return list(await session.scalars(stmt.order_by(SavedArticle.created_at.desc()).limit(limit)))


async def count_saved(session: AsyncSession, user_id: uuid.UUID) -> int:
    stmt = select(func.count()).select_from(SavedArticle).where(SavedArticle.user_id == user_id)
    return int((await session.execute(stmt)).scalar_one())


async def save(
    session: AsyncSession, user_id: uuid.UUID, slug: str, ord_: int, note: str | None
) -> SavedArticle:
    """Save (or return the already saved) article; idempotent per user + law + article."""
    lt = await law_text(session, slug)
    chunk = next((c for c in lt.articles if c.ord == ord_), None) if lt else None
    if lt is None or chunk is None:
        raise ArticleNotFoundError
    if await count_saved(session, user_id) >= LIMIT:
        raise SavedLimitError
    note = (note or "").strip() or None
    await session.execute(
        insert(SavedArticle)
        .values(
            user_id=user_id,
            law_slug=lt.law.slug,
            law_title=lt.law.title,
            path=chunk.path,
            ord=chunk.ord,
            excerpt=_excerpt(chunk.text),
            note=note,
        )
        .on_conflict_do_nothing(constraint="uq_saved_article_user_law_path")
    )
    await session.commit()
    row = await session.scalar(
        select(SavedArticle).where(
            SavedArticle.user_id == user_id,
            SavedArticle.law_slug == lt.law.slug,
            SavedArticle.path == chunk.path,
        )
    )
    assert row is not None
    return row


async def _own(session: AsyncSession, user_id: uuid.UUID, saved_id: uuid.UUID) -> SavedArticle:
    row = await session.get(SavedArticle, saved_id)
    if row is None or row.user_id != user_id:
        raise SavedNotFoundError
    return row


async def set_note(
    session: AsyncSession, user_id: uuid.UUID, saved_id: uuid.UUID, note: str
) -> SavedArticle:
    row = await _own(session, user_id, saved_id)
    row.note = note.strip() or None
    row.updated_at = datetime.now(UTC)
    await session.commit()
    return row


async def remove(session: AsyncSession, user_id: uuid.UUID, saved_id: uuid.UUID) -> None:
    await session.delete(await _own(session, user_id, saved_id))
    await session.commit()
