"""arq worker: `arq app.workers.worker.WorkerSettings`."""

from __future__ import annotations

import uuid
from typing import Any, ClassVar

from arq import cron
from arq.connections import RedisSettings

from app.core.config import get_settings
from app.core.telemetry import configure_logging, configure_tracing
from app.db import get_sessionmaker
from app.integrations.gemini import get_llm
from app.models import SourceStatus
from app.services.ingestion import ingest_source
from app.services.library import sync_library
from app.services.review import run_review


async def ingest(ctx: dict[str, Any], source_id: str) -> str:
    settings = get_settings()
    async with get_sessionmaker()() as session:
        status = await ingest_source(session, get_llm(settings), uuid.UUID(source_id))
    if status == SourceStatus.failed_retryable and ctx.get("job_try", 1) < 4:
        from arq import Retry

        raise Retry(defer=30 * ctx.get("job_try", 1))
    return status.value


async def review(ctx: dict[str, Any], review_id: str) -> str:
    settings = get_settings()
    async with get_sessionmaker()() as session:
        status = await run_review(session, get_llm(settings), settings, uuid.UUID(review_id))
    return status.value


async def library(ctx: dict[Any, Any]) -> dict[str, str]:
    """Daily: refresh the built-in law library from the official texts (only changed codes)."""
    settings = get_settings()
    async with get_sessionmaker()() as session:
        return await sync_library(session, get_llm(settings), settings)


async def startup(_: dict[str, Any]) -> None:
    s = get_settings()
    configure_logging(s.log_level)
    configure_tracing(s)


class WorkerSettings:
    functions: ClassVar[list[Any]] = [ingest, review, library]
    # 21:00 UTC = 02:00 Almaty; also on worker start, so a fresh environment has the library
    cron_jobs: ClassVar[list[Any]] = [cron(library, hour={21}, minute={0}, run_at_startup=True)]
    on_startup = startup
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    max_jobs = 8
    job_timeout = 600
    max_tries = 4
