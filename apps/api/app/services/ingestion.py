"""Source ingestion pipeline: parse → chunk → embed → store. Runs in the arq worker only."""

from __future__ import annotations

import hashlib
import io
import uuid

import httpx
import structlog
from opentelemetry import trace
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.resilience import CircuitOpenError, RetryableError
from app.integrations.fetcher import UnsafeUrlError, fetch_document
from app.integrations.gemini import LLM, LLMRejectedError
from app.models import Chunk, Source, SourceKind, SourceStatus
from app.services.chunker import chunk_legal_text

log = structlog.get_logger()
tracer = trace.get_tracer(__name__)
EMBED_BATCH = 100
# Provider-side unavailability (quota, outage). Not the user's document: degrade, don't fail.
EMBED_UNAVAILABLE = (RetryableError, CircuitOpenError, TimeoutError, httpx.TransportError)


async def embed_or_defer(llm: LLM, texts: list[str]) -> list[list[float] | None]:
    """Vectors for `texts`, or None for each once the provider is unavailable.

    A chunk without a vector is still found by full-text search, and `backfill_embeddings`
    adds the vector later, so an exhausted quota no longer blocks uploads (#238).
    """
    out: list[list[float] | None] = []
    for i in range(0, len(texts), EMBED_BATCH):
        batch = texts[i : i + EMBED_BATCH]
        if len(out) == i:  # no batch has been deferred yet
            try:
                out += await llm.embed(batch)
                continue
            except EMBED_UNAVAILABLE as exc:
                log.warning("embed_deferred", error=type(exc).__name__, texts=len(texts) - i)
        out += [None] * len(batch)
    return out


async def backfill_embeddings(session: AsyncSession, llm: LLM, limit: int = EMBED_BATCH) -> int:
    """Add vectors to up to `limit` chunks stored without one. Returns how many were filled."""
    rows = list(await session.scalars(select(Chunk).where(Chunk.embedding.is_(None)).limit(limit)))
    if not rows:
        return 0
    try:
        vectors = await llm.embed([f"{c.path}\n{c.text}" for c in rows])
    except EMBED_UNAVAILABLE as exc:
        log.info("embed_backfill_waiting", error=type(exc).__name__, pending=len(rows))
        return 0
    for c, v in zip(rows, vectors, strict=True):
        c.embedding = v
    await session.commit()
    log.info("embed_backfilled", chunks=len(rows))
    return len(rows)


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def parse_pdf(data: bytes) -> str:
    import pdfplumber

    with pdfplumber.open(io.BytesIO(data)) as pdf:
        return "\n".join(page.extract_text() or "" for page in pdf.pages)


def parse_docx(data: bytes) -> str:
    import docx

    document = docx.Document(io.BytesIO(data))
    return "\n".join(p.text for p in document.paragraphs)


async def _load_text(source: Source) -> str:
    if source.kind in {SourceKind.adilet, SourceKind.url}:
        if source.uri is None:
            raise ValueError("missing_uri")
        fetched = await fetch_document(source.uri)
        if source.title.startswith("http"):
            source.title = fetched.title
        return fetched.text
    if source.raw_text is None:
        raise ValueError("missing_text")
    return source.raw_text


async def ingest_source(session: AsyncSession, llm: LLM, source_id: uuid.UUID) -> SourceStatus:
    source = await session.get(Source, source_id)
    if source is None:
        return SourceStatus.failed
    with tracer.start_as_current_span("ingest.source") as span:
        span.set_attribute("source.kind", source.kind.value)
        source.status = SourceStatus.processing
        await session.commit()
        try:
            text = await _load_text(source)
            drafts = chunk_legal_text(text)
            if not drafts:
                raise ValueError("empty_document")
            source.raw_text = text
            await session.execute(delete(Chunk).where(Chunk.source_id == source.id))
            vectors = await embed_or_defer(llm, [f"{d.path}\n{d.text}" for d in drafts])
            session.add_all(
                Chunk(
                    source_id=source.id,
                    notebook_id=source.notebook_id,
                    ord=d.ord,
                    path=d.path,
                    text=d.text,
                    char_start=d.char_start,
                    char_end=d.char_end,
                    embedding=v,
                )
                for d, v in zip(drafts, vectors, strict=True)
            )
            source.chunk_count = len(drafts)
            source.status = SourceStatus.ready
            source.error = None
            span.set_attribute("chunks", len(drafts))
        except (RetryableError, CircuitOpenError, TimeoutError, httpx.TransportError) as exc:
            source.status, source.error = SourceStatus.failed_retryable, type(exc).__name__
        except LLMRejectedError as exc:
            # Our model provider refused us (key/region/API config) — not the user's document.
            source.status, source.error = SourceStatus.failed, exc.code
            log.error("llm_rejected", source_id=str(source.id), code=exc.code, detail=exc.detail)
        except httpx.HTTPStatusError as exc:
            source.status = SourceStatus.failed
            source.error = f"fetch_http_{exc.response.status_code}"
        except httpx.HTTPError:
            source.status, source.error = SourceStatus.failed, "fetch_failed"
        except (UnsafeUrlError, ValueError) as exc:
            source.status, source.error = SourceStatus.failed, str(exc)[:200]
        await session.commit()
        log.info(
            "source_ingested",
            source_id=str(source.id),
            status=source.status.value,
            chunks=source.chunk_count,
        )
        return source.status
