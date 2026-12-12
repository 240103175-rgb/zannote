"""ZanNote's built-in law library: the main codes of Kazakhstan are already inside every notebook.

Users add only their own documents (a contract, internal policies); retrieval, answers and
contract reviews always search the notebook's sources **plus** the library. The library is a
system-owned notebook (`notebook.is_library`) kept current by a daily sync job: it downloads the
official consolidated text of each code (ИПС «Әділет», the Ministry of Justice's official legal
database — official texts are not objects of copyright under Kazakhstan's copyright law) and
re-ingests a code only when its text changed. Offline (`ZN_LLM_MODE=fake`: CI, E2E, demos
without network) it is seeded with verified excerpts so the whole pipeline still works.
ADR-0008.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from pathlib import Path

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.integrations.fetcher import fetch_document
from app.integrations.gemini import LLM
from app.models import AppUser, Notebook, Source, SourceKind, SourceStatus
from app.services.ingestion import ingest_source, sha256_text

log = structlog.get_logger()
SYSTEM_EMAIL = "library@zannote.kz"
HERE = Path(__file__).resolve().parent.parent / "library"


@dataclass(frozen=True)
class Code:
    slug: str
    title: str
    official_url: str
    offline_file: str | None = None


# The codes a contract in Kazakhstan most often depends on. Order = display order.
CATALOG: tuple[Code, ...] = (
    Code(
        "labour",
        "Трудовой кодекс РК",
        "https://adilet.zan.kz/rus/docs/K1500000414",
        "labour_code_offline.txt",
    ),
    Code(
        "civil-general",
        "Гражданский кодекс РК (Общая часть)",
        "https://adilet.zan.kz/rus/docs/K940001000_",
    ),
    Code(
        "civil-special",
        "Гражданский кодекс РК (Особенная часть)",
        "https://adilet.zan.kz/rus/docs/K990000409_",
    ),
    Code(
        "entrepreneur",
        "Предпринимательский кодекс РК",
        "https://adilet.zan.kz/rus/docs/K1500000375",
    ),
)


async def library_ids(session: AsyncSession) -> list[uuid.UUID]:
    return list(await session.scalars(select(Notebook.id).where(Notebook.is_library.is_(True))))


async def is_library_notebook(session: AsyncSession, notebook_id: uuid.UUID) -> bool:
    return bool(await session.scalar(select(Notebook.is_library).where(Notebook.id == notebook_id)))


async def _library_notebook(session: AsyncSession) -> Notebook:
    nb = await session.scalar(select(Notebook).where(Notebook.is_library.is_(True)).limit(1))
    if nb is not None:
        return nb
    owner = await session.scalar(select(AppUser).where(AppUser.email == SYSTEM_EMAIL))
    if owner is None:
        owner = AppUser(email=SYSTEM_EMAIL, display_name="Библиотека ZanNote")
        session.add(owner)
        await session.flush()
    nb = Notebook(owner_id=owner.id, title="Библиотека законов РК", is_library=True)
    session.add(nb)
    await session.commit()
    return nb


async def _text_for(code: Code, settings: Settings) -> str | None:
    if settings.llm_mode == "fake":  # offline: no network in CI / E2E / demos
        if code.offline_file is None:
            return None
        return (HERE / code.offline_file).read_text(encoding="utf-8")
    fetched = await fetch_document(code.official_url)
    return fetched.text


async def sync_library(session: AsyncSession, llm: LLM, settings: Settings) -> dict[str, str]:
    """Create/refresh library codes. Idempotent; re-ingests only codes whose text changed."""
    nb = await _library_notebook(session)
    result: dict[str, str] = {}
    for code in CATALOG:
        try:
            text = await _text_for(code, settings)
        except Exception as exc:  # one unreachable code must not stop the others
            log.warning("library_fetch_failed", code=code.slug, error=type(exc).__name__)
            result[code.slug] = "fetch_failed"
            continue
        if not text:
            result[code.slug] = "skipped"
            continue
        digest = sha256_text(text)
        source = await session.scalar(
            select(Source).where(Source.notebook_id == nb.id, Source.uri == code.official_url)
        )
        if (
            source is not None
            and source.content_sha256 == digest
            and source.status == SourceStatus.ready
        ):
            result[code.slug] = "unchanged"
            continue
        if source is None:
            source = Source(
                notebook_id=nb.id, kind=SourceKind.text, uri=code.official_url, title=code.title
            )
            session.add(source)
        source.raw_text, source.content_sha256, source.title = text, digest, code.title
        await session.commit()
        status = await ingest_source(session, llm, source.id)
        result[code.slug] = status.value
    log.info("library_synced", **result)
    return result


async def list_library(session: AsyncSession) -> list[Source]:
    ids = await library_ids(session)
    if not ids:
        return []
    order = {c.title: i for i, c in enumerate(CATALOG)}
    rows = list(await session.scalars(select(Source).where(Source.notebook_id.in_(ids))))
    return sorted(rows, key=lambda s: order.get(s.title, 99))
