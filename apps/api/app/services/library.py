"""Built-in law library: core codes of Kazakhstan, embedded once, added to a notebook instantly.

Why: adding a law by link made every user wait for adilet.zan.kz and for embeddings, and failed
whenever adilet was slow. The library is ingested once by the worker (`seed_library`) into a
system notebook; "add from library" then copies the stored chunks and vectors in one SQL
statement, so it needs neither adilet nor Gemini at request time.
"""

from __future__ import annotations

import asyncio
import hashlib
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx
import structlog
from sqlalchemy import func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.resilience import CircuitOpenError, RetryableError
from app.integrations.gemini import LLM, Generation, Judgement
from app.models import AppUser, Chunk, LibraryLaw, Notebook, Source, SourceKind, SourceStatus
from app.services.ingestion import ingest_source
from app.services.retrieval import build_tsquery

log = structlog.get_logger()

LIBRARY_USER_ID = uuid.uuid5(uuid.NAMESPACE_URL, "https://zannote.kz/library/user")
LIBRARY_NOTEBOOK_ID = uuid.uuid5(uuid.NAMESPACE_URL, "https://zannote.kz/library/notebook")
LIBRARY_EMAIL = "library@system.zannote.kz"


@dataclass(frozen=True)
class Law:
    slug: str
    title: str
    summary: str
    url: str
    sha: str | None = None  # admin-added laws: the library source's content hash (#265)
    hidden: bool = False
    custom: bool = False


CATALOG: tuple[Law, ...] = (
    Law(
        "labor-code",
        "Трудовой кодекс РК",
        "Приём и увольнение, отпуска, зарплата, рабочее время, больничные.",
        "https://adilet.zan.kz/rus/docs/K1500000414",
    ),
    Law(
        "civil-code-general",
        "Гражданский кодекс РК (Общая часть)",
        "Сделки, договоры, сроки исковой давности, собственность, обязательства.",
        "https://adilet.zan.kz/rus/docs/K940001000_",
    ),
    Law(
        "civil-code-special",
        "Гражданский кодекс РК (Особенная часть)",
        "Купля-продажа, аренда, подряд, займ, наследование.",
        "https://adilet.zan.kz/rus/docs/K990000409_",
    ),
    Law(
        "administrative-code",
        "Кодекс об административных правонарушениях РК",
        "Штрафы, административная ответственность, ПДД, порядок обжалования.",
        "https://adilet.zan.kz/rus/docs/K1400000235",
    ),
    Law(
        "consumer-protection",
        "Закон «О защите прав потребителей»",
        "Возврат и обмен товара, гарантия, некачественные услуги, претензии.",
        "https://adilet.zan.kz/rus/docs/Z100000274_",
    ),
    Law(
        "marriage-family-code",
        "Кодекс «О браке (супружестве) и семье»",
        "Брак и развод, алименты, раздел имущества, права детей.",
        "https://adilet.zan.kz/rus/docs/K1100000518",
    ),
)
BY_SLUG = {law.slug: law for law in CATALOG}


def law_sha(law: Law) -> str:
    # Same key as a source added by URL, so the library and a pasted link dedupe in a notebook.
    return law.sha or hashlib.sha256(law.url.encode()).hexdigest()


async def catalog(session: AsyncSession) -> list[Law]:
    """The built-in catalog with the admin's edits applied, then laws the admin added (#265)."""
    rows = {r.slug: r for r in await session.scalars(select(LibraryLaw))}
    out = []
    for law in CATALOG:
        r = rows.pop(law.slug, None)
        if r is not None:
            law = Law(
                law.slug, r.title or law.title, r.summary or law.summary, law.url, hidden=r.hidden
            )
        out.append(law)
    for r in sorted(rows.values(), key=lambda r: r.created_at):
        out.append(
            Law(
                r.slug,
                r.title or r.slug,
                r.summary or "",
                r.url or "",
                sha=r.content_sha256,
                hidden=r.hidden,
                custom=True,
            )
        )
    return out


async def find_law(session: AsyncSession, slug: str) -> Law | None:
    return next((law for law in await catalog(session) if law.slug == slug), None)


class PatientLLM:
    """Embeddings that wait out rate limits instead of failing a 1000-article code midway.

    The free Gemini tier allows few embedding tokens per minute; a whole code exceeds it. The
    seed job is background work, so it sleeps and retries the same batch.
    """

    def __init__(
        self, inner: LLM, *, wait_s: float = 30.0, tries: int = 4, pace_s: float = 0.0
    ) -> None:
        self.inner, self.wait_s, self.tries, self.pace_s = inner, wait_s, tries, pace_s

    async def embed(self, texts: list[str]) -> list[list[float]]:
        # Pace first: the seed shares the per-minute quota with users' uploads and questions.
        await asyncio.sleep(self.pace_s)
        for attempt in range(1, self.tries + 1):
            try:
                return await self.inner.embed(texts)
            except (RetryableError, CircuitOpenError, TimeoutError, httpx.TransportError) as exc:
                if attempt == self.tries:
                    raise
                log.warning(
                    "library_embed_waiting",
                    attempt=attempt,
                    wait_s=self.wait_s,
                    error=type(exc).__name__,
                    reason=str(exc)[:80],
                )
                await asyncio.sleep(self.wait_s)
        raise RuntimeError("unreachable")

    async def answer(self, system: str, prompt: str, n_sources: int) -> Generation:
        return await self.inner.answer(system, prompt, n_sources)

    async def review_clause(
        self, system: str, prompt: str, clause: str, sources: list[tuple[str, str]]
    ) -> Judgement:
        return await self.inner.review_clause(system, prompt, clause, sources)


async def _ensure_owner(session: AsyncSession) -> None:
    if await session.get(AppUser, LIBRARY_USER_ID) is None:
        # No password and no Google id: this account can never sign in.
        session.add(
            AppUser(id=LIBRARY_USER_ID, email=LIBRARY_EMAIL, display_name="ZanNote Library")
        )
        await session.flush()
    if await session.get(Notebook, LIBRARY_NOTEBOOK_ID) is None:
        session.add(
            Notebook(id=LIBRARY_NOTEBOOK_ID, owner_id=LIBRARY_USER_ID, title="ZanNote Library")
        )
    await session.commit()


async def _library_sources(session: AsyncSession) -> dict[str, Source]:
    rows = await session.scalars(select(Source).where(Source.notebook_id == LIBRARY_NOTEBOOK_ID))
    return {s.content_sha256: s for s in rows}


def seed_slugs(raw: str) -> set[str]:
    """Parse the `library_seed` setting; unknown slugs are ignored."""
    return {s.strip() for s in raw.split(",") if s.strip() in BY_SLUG}


async def seed_library(
    session: AsyncSession, llm: LLM, slugs: set[str] | None = None, pace_s: float = 0.0
) -> dict[str, str]:
    """Idempotent: create missing library sources and ingest those that are not ready yet.

    Only `slugs` (default: the whole catalog) are seeded.
    """
    await _ensure_owner(session)
    existing = await _library_sources(session)
    result: dict[str, str] = {}
    for law in CATALOG:
        if slugs is not None and law.slug not in slugs:
            continue
        src = existing.get(law_sha(law))
        if src is None:
            src = Source(
                notebook_id=LIBRARY_NOTEBOOK_ID,
                kind=SourceKind.adilet,
                uri=law.url,
                title=law.title,
                content_sha256=law_sha(law),
            )
            session.add(src)
            await session.commit()
        if src.status != SourceStatus.ready:
            log.info("library_law_seeding", slug=law.slug)
            status = await ingest_source(session, PatientLLM(llm, pace_s=pace_s), src.id)
            await session.refresh(src)
            log.info("library_law_seeded", slug=law.slug, status=status.value, error=src.error)
        result[law.slug] = src.status.value
    return result


@dataclass(frozen=True)
class LibraryEntry:
    law: Law
    ready: bool
    chunk_count: int
    status: str = "missing"  # the library source's status; "missing" = not ingested


async def list_library(
    session: AsyncSession, seeded: set[str] | None = None, *, include_hidden: bool = False
) -> list[LibraryEntry]:
    """Laws that are ready, plus those being seeded or added by the admin. A built-in law that
    is neither ready nor seeded is not offered; hidden laws only with `include_hidden`."""
    existing = await _library_sources(session)
    out = []
    for law in await catalog(session):
        if law.hidden and not include_hidden:
            continue
        src = existing.get(law_sha(law))
        ready = src is not None and src.status == SourceStatus.ready
        offered = ready or law.custom or seeded is None or law.slug in seeded
        if not offered and not include_hidden:
            continue
        status = src.status.value if src else "missing"
        out.append(LibraryEntry(law, ready, src.chunk_count if src and ready else 0, status))
    return out


async def add_custom_law(
    session: AsyncSession, *, title: str, summary: str, url: str | None, text: str | None
) -> tuple[Law, Source]:
    """Admin: put a new law into the library notebook; the caller enqueues its ingestion."""
    await _ensure_owner(session)
    if url:
        sha, kind = hashlib.sha256(url.encode()).hexdigest(), SourceKind.adilet
    else:
        sha, kind = hashlib.sha256((text or "").encode()).hexdigest(), SourceKind.text
    slug = f"custom-{sha[:10]}"
    src = Source(
        notebook_id=LIBRARY_NOTEBOOK_ID,
        kind=kind,
        uri=url,
        title=title,
        raw_text=None if url else text,
        content_sha256=sha,
    )
    session.add(src)
    session.add(LibraryLaw(slug=slug, title=title, summary=summary, url=url, content_sha256=sha))
    await session.commit()
    return Law(slug, title, summary, url or "", sha=sha, custom=True), src


async def edit_law(
    session: AsyncSession,
    slug: str,
    *,
    title: str | None = None,
    summary: str | None = None,
    hidden: bool | None = None,
) -> None:
    """Admin: rename, re-describe, hide or show a law (built-in or added)."""
    row = await session.get(LibraryLaw, slug)
    if row is None:
        row = LibraryLaw(slug=slug)
        session.add(row)
    if title is not None:
        row.title = title.strip() or None
    if summary is not None:
        row.summary = summary.strip() or None
    if hidden is not None:
        row.hidden = hidden
    await session.commit()


LEGAL_STATUSES = ("in_force", "repealed", "unknown")


async def meta_row(session: AsyncSession, slug: str) -> LibraryLaw | None:
    return await session.get(LibraryLaw, slug)


async def set_meta(session: AsyncSession, slug: str, values: dict[str, object]) -> LibraryLaw:
    """Admin: legal metadata checked against the official source (#356). Overwrites every field:
    a field left empty means "not known", never a guess."""
    row = await session.get(LibraryLaw, slug)
    if row is None:
        row = LibraryLaw(slug=slug)
        session.add(row)
    for key, value in values.items():
        setattr(row, key, value)
    row.meta_checked_at = datetime.now(UTC)
    await session.commit()
    return row


class LibraryNotReadyError(LookupError):
    pass


LIBRARY_URI = "library:"


def library_uri(slug: str) -> str:
    """The uri a notebook copy of a text-only library law carries (#270)."""
    return f"{LIBRARY_URI}{slug}"


async def add_to_notebook(session: AsyncSession, notebook_id: uuid.UUID, slug: str) -> Source:
    """Copy a ready library law (text, chunks, vectors) into a notebook. Raises IntegrityError
    if the notebook already has it, LibraryNotReadyError if it is not ingested yet."""
    law = await find_law(session, slug)
    if law is None:
        raise LibraryNotReadyError(slug)
    lib = (await _library_sources(session)).get(law_sha(law))
    if lib is None or lib.status != SourceStatus.ready:
        raise LibraryNotReadyError(slug)
    src = Source(
        notebook_id=notebook_id,
        kind=lib.kind,
        # a law added as text has no adilet link: mark the copy so the web knows it is a law
        uri=lib.uri or library_uri(law.slug),
        title=law.title,
        status=SourceStatus.ready,
        content_sha256=lib.content_sha256,
        raw_text=lib.raw_text,
        chunk_count=lib.chunk_count,
    )
    session.add(src)
    await session.flush()
    await session.execute(
        text(
            "INSERT INTO chunk (id, source_id, notebook_id, ord, path, text, char_start, char_end,"
            " embedding) SELECT gen_random_uuid(), :dst, :nb, ord, path, text, char_start,"
            " char_end, embedding FROM chunk WHERE source_id = :src"
        ),
        {"dst": src.id, "nb": notebook_id, "src": lib.id},
    )
    await session.commit()
    return src


# --- reading and searching the library (#270) -------------------------------------------------

ARTICLE_RE = re.compile(r"^\s*(?:ст(?:атья|\.)?\s*)?(\d{1,4}(?:-\d{1,2})?)\s*(?:-?бап)?\s*$", re.I)


@dataclass(frozen=True)
class LawText:
    law: Law
    source: Source
    articles: list[Chunk]


async def _visible_sources(session: AsyncSession) -> dict[uuid.UUID, Law]:
    """Ready library sources of laws that are not hidden: source id -> law."""
    by_sha = await _library_sources(session)
    out = {}
    for law in await catalog(session):
        src = by_sha.get(law_sha(law))
        if not law.hidden and src is not None and src.status == SourceStatus.ready:
            out[src.id] = law
    return out


async def law_text(session: AsyncSession, slug: str) -> LawText | None:
    """A visible, ready law with its fragments in reading order; None if there is none."""
    for src_id, law in (await _visible_sources(session)).items():
        if law.slug == slug:
            src = await session.get(Source, src_id)
            chunks = await session.scalars(
                select(Chunk).where(Chunk.source_id == src_id).order_by(Chunk.char_start)
            )
            return LawText(law, src, list(chunks)) if src else None
    return None


@dataclass(frozen=True)
class Hit:
    law: Law
    ord: int
    path: str
    snippet: str


def _tsquery(q: str, op: str) -> str:
    return build_tsquery(q).replace(" | ", f" {op} ")


async def search_library(
    session: AsyncSession, q: str, slug: str | None = None, limit: int = 30
) -> list[Hit]:
    """Article number ("ст. 68", "68") → that article; otherwise full-text over the library,
    all words first, any word if nothing matches. No Gemini and no adilet involved."""
    sources = await _visible_sources(session)
    if slug is not None:
        sources = {k: v for k, v in sources.items() if v.slug == slug}
    if not sources:
        return []
    ids = list(sources)
    m = ARTICLE_RE.match(q)
    if m:
        n = m.group(1)
        rows = (
            await session.execute(
                select(Chunk.source_id, Chunk.ord, Chunk.path, Chunk.text)
                .where(
                    Chunk.source_id.in_(ids),
                    or_(
                        Chunk.path.op("~")(rf"(^|> )Статья {n}( >|$)"),
                        Chunk.path.op("~")(rf"(^|> ){n}-бап( >|$)"),
                    ),
                )
                .order_by(Chunk.char_start)
                .limit(limit)
            )
        ).all()
        return [Hit(sources[r.source_id], r.ord, r.path, r.text[:240]) for r in rows]
    for op in ("&", "|"):
        tsq = _tsquery(q, op)
        if not tsq:
            return []
        query = func.to_tsquery("simple", tsq)
        rows = (
            await session.execute(
                select(
                    Chunk.source_id,
                    Chunk.ord,
                    Chunk.path,
                    func.ts_headline(
                        "simple",
                        Chunk.text,
                        query,
                        "StartSel=«‹, StopSel=›», MaxWords=28, MinWords=10, MaxFragments=1",
                    ).label("snippet"),
                )
                .where(Chunk.source_id.in_(ids), Chunk.tsv.op("@@")(query))
                .order_by(func.ts_rank_cd(Chunk.tsv, query).desc())
                .limit(limit)
            )
        ).all()
        if rows:
            return [Hit(sources[r.source_id], r.ord, r.path, r.snippet) for r in rows]
    return []


async def law_for_source(session: AsyncSession, source: Source) -> tuple[Law, Source] | None:
    """The library law a notebook source was copied from (same content key), with the library's
    own copy, whose `created_at` is when the text was loaded into ZanNote (#364)."""
    if not source.content_sha256:
        return None
    lib = (await _library_sources(session)).get(source.content_sha256)
    if lib is None:
        return None
    law = next((x for x in await catalog(session) if law_sha(x) == source.content_sha256), None)
    return (law, lib) if law else None
