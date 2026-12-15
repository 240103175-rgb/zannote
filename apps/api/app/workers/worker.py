"""arq worker: `arq app.workers.worker.WorkerSettings`."""

from __future__ import annotations

import uuid
from typing import Any, ClassVar

from arq import func
from arq.connections import RedisSettings

from app.core.config import get_settings
from app.core.telemetry import configure_logging, configure_tracing
from app.db import get_sessionmaker
from app.integrations.gemini import get_llm
from app.models import SourceStatus
from app.services.ingestion import ingest_source
from app.services.library import seed_library, seed_slugs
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


async def library(ctx: dict[Any, Any], *_: Any, **__: Any) -> dict[str, str]:
    """Fetch + embed the built-in law library once; later runs only fill gaps (idempotent)."""
    settings = get_settings()
    async with get_sessionmaker()() as session:
        return await seed_library(
            session,
            get_llm(settings),
            seed_slugs(settings.library_seed),
            pace_s=settings.library_pace_s,
        )


async def startup(ctx: dict[str, Any]) -> None:
    s = get_settings()
    configure_logging(s.log_level)
    configure_tracing(s)
    # Each worker start re-checks the library; the job id dedupes a queued/running seed across
    # replicas (keep_result=0 frees the id once it finishes, so the next start runs again),
    # and a run where every law is ready is only a few SELECTs.
    await ctx["redis"].enqueue_job("library", _job_id="library-seed")


class WorkerSettings:
    functions: ClassVar[list[Any]] = [
        ingest,
        review,
        func(library, timeout=4 * 3600, max_tries=1, keep_result=0),
    ]
    on_startup = startup
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    max_jobs = 8
    job_timeout = 600
    max_tries = 4
    # arq deletes the shared health key on shutdown; refresh it often so a terminating old pod
    # cannot leave the new one failing its liveness probe for the default hour.
    health_check_interval = 30
