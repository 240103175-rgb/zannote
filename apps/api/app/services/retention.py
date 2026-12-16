"""Erase what users deleted (#339): soft delete is only the trash, not the end.

A notebook in the trash can be restored for TRASH_DAYS; after that it is erased with everything in
it (sources, chunks, questions, answers, citations, reviews, members, share links all cascade from
`notebook`). A deleted account's notebooks are erased on the next run: nobody can restore them.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import structlog
from sqlalchemy import ColumnElement, and_, delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AppUser, Notebook
from app.services.library import LIBRARY_NOTEBOOK_ID

log = structlog.get_logger()

TRASH_DAYS = 30
BATCH = 50  # notebooks per transaction: big notebooks hold thousands of chunks


def _erasable(now: datetime) -> ColumnElement[bool]:
    owner_gone = select(AppUser.id).where(AppUser.deleted_at.is_not(None))
    return and_(
        Notebook.deleted_at.is_not(None),
        Notebook.id != LIBRARY_NOTEBOOK_ID,
        or_(
            Notebook.deleted_at <= now - timedelta(days=TRASH_DAYS),
            Notebook.owner_id.in_(owner_gone),
        ),
    )


async def purge_deleted_notebooks(session: AsyncSession, now: datetime | None = None) -> int:
    """Erase notebooks past the trash window or of deleted accounts; returns how many."""
    now = now or datetime.now(UTC)
    total = 0
    while True:
        ids: list[uuid.UUID] = list(
            await session.scalars(select(Notebook.id).where(_erasable(now)).limit(BATCH))
        )
        if not ids:
            break
        await session.execute(delete(Notebook).where(Notebook.id.in_(ids)))
        await session.commit()
        total += len(ids)
    if total:
        # ids and counts only: never titles or document text (AGENTS.md rule 7)
        log.info("notebooks_purged", count=total)
    return total
