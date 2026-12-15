"""Built-in law library: core codes of Kazakhstan, embedded once, added to a notebook instantly.

Why: adding a law by link made every user wait for adilet.zan.kz and for embeddings, and failed
whenever adilet was slow. The library is ingested once by the worker (`seed_library`) into a
system notebook; "add from library" then copies the stored chunks and vectors in one SQL
statement, so it needs neither adilet nor Gemini at request time.
"""

from __future__ import annotations

import asyncio
import hashlib
import uuid
from dataclasses import dataclass

import httpx
import structlog
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.resilience import CircuitOpenError, RetryableError
from app.integrations.gemini import LLM, Generation, Judgement
from app.models import AppUser, Notebook, Source, SourceKind, SourceStatus
from app.services.ingestion import ingest_source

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
    return hashlib.sha256(law.url.encode()).hexdigest()


class PatientLLM:
    """Embeddings that wait out rate limits instead of failing a 1000-article code midway.

    The free Gemini tier allows few embedding tokens per minute; a whole code exceeds it. The
    seed job is background work, so it sleeps and retries the same batch.
    """

    def __init__(
        self, inner: LLM, *, wait_s: float = 30.0, tries: int = 30, pace_s: float = 0.0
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


async def list_library(session: AsyncSession, seeded: set[str] | None = None) -> list[LibraryEntry]:
    """Laws that are ready, plus those being seeded. A law that is neither is not offered."""
    existing = await _library_sources(session)
    out = []
    for law in CATALOG:
        src = existing.get(law_sha(law))
        ready = src is not None and src.status == SourceStatus.ready
        if not ready and seeded is not None and law.slug not in seeded:
            continue
        out.append(LibraryEntry(law, ready, src.chunk_count if src and ready else 0))
    return out


class LibraryNotReadyError(LookupError):
    pass


async def add_to_notebook(session: AsyncSession, notebook_id: uuid.UUID, slug: str) -> Source:
    """Copy a ready library law (text, chunks, vectors) into a notebook. Raises IntegrityError
    if the notebook already has it, LibraryNotReadyError if it is not ingested yet."""
    law = BY_SLUG[slug]
    lib = (await _library_sources(session)).get(law_sha(law))
    if lib is None or lib.status != SourceStatus.ready:
        raise LibraryNotReadyError(slug)
    src = Source(
        notebook_id=notebook_id,
        kind=SourceKind.adilet,
        uri=law.url,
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
