"""The article around a cited fragment, so the reader sees the norm in place (#364).

A citation points at one chunk (often one paragraph). The reader needs the whole article with
that paragraph marked, and where the text comes from. Everything here is read from the
notebook's own stored chunks: nothing is fetched from adilet at request time.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Chunk

ARTICLE = re.compile(r"^(Статья\s+\d|Article\s+\d|\d+[-‑]?\s*бап)", re.IGNORECASE)
MAX_FRAGMENTS = 60


def article_prefix(path: str) -> str | None:
    """'Глава 6 > Статья 68 > п. 1' -> 'Глава 6 > Статья 68'; None when no article is named."""
    parts = [p.strip() for p in path.split(">")]
    for i, part in enumerate(parts):
        if ARTICLE.match(part):
            return " > ".join(parts[: i + 1])
    return None


@dataclass(frozen=True)
class Context:
    article: str
    fragments: list[Chunk]


async def article_of(session: AsyncSession, chunk: Chunk) -> Context:
    """The cited chunk's article in reading order (or just the chunk when no article is named)."""
    prefix = article_prefix(chunk.path)
    if prefix is None:
        return Context(chunk.path, [chunk])
    rows = await session.scalars(
        select(Chunk)
        .where(
            Chunk.source_id == chunk.source_id,
            or_(Chunk.path == prefix, Chunk.path.startswith(f"{prefix} > ", autoescape=True)),
        )
        .order_by(Chunk.char_start)
        .limit(MAX_FRAGMENTS)
    )
    found = list(rows)
    if not any(c.id == chunk.id for c in found):
        found = [chunk]
    return Context(prefix, found)
