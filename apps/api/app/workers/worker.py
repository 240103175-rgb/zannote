"""arq worker: `arq app.workers.worker.WorkerSettings`."""

from __future__ import annotations

import uuid
from typing import Any, ClassVar

from arq import cron, func
from arq.connections import RedisSettings
from arq.constants import (
    default_queue_name,
    in_progress_key_prefix,
    job_key_prefix,
    result_key_prefix,
    retry_key_prefix,
)

from app.core.config import get_settings
from app.core.telemetry import configure_logging, configure_tracing
from app.db import get_sessionmaker
from app.integrations.gemini import get_llm
from app.models import SourceStatus
from app.services.ingestion import backfill_embeddings, ingest_source
from app.services.library import seed_library, seed_slugs
from app.services.retention import purge_deleted_notebooks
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


async def backfill(ctx: dict[Any, Any], *_: Any, **__: Any) -> int:
    """Cron: add vectors to chunks stored while the embedding quota was out (#238)."""
    async with get_sessionmaker()() as session:
        return await backfill_embeddings(session, get_llm(get_settings()))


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


async def purge(ctx: dict[Any, Any], *_: Any, **__: Any) -> int:
    """Cron: erase notebooks past the 30-day trash and those of deleted accounts (#339)."""
    async with get_sessionmaker()() as session:
        return await purge_deleted_notebooks(session)


SEED_JOB = "library-seed"
SEED_KEY_PREFIXES = (job_key_prefix, in_progress_key_prefix, retry_key_prefix, result_key_prefix)


async def startup(ctx: dict[str, Any]) -> None:
    s = get_settings()
    configure_logging(s.log_level)
    configure_tracing(s)
    # Each worker start re-checks the library (a run where every law is ready is only a few
    # SELECTs). A seed killed by a restart leaves its job and in-progress keys for the job's
    # whole timeout, which would block the new seed for hours: clear them first (#236). The
    # worker runs as a single replica, so no live seed is cut off by this.
    redis = ctx["redis"]
    await redis.delete(*(f"{p}{SEED_JOB}" for p in SEED_KEY_PREFIXES))
    await redis.zrem(default_queue_name, SEED_JOB)
    await redis.enqueue_job("library", _job_id=SEED_JOB)


class WorkerSettings:
    functions: ClassVar[list[Any]] = [
        ingest,
        review,
        func(library, timeout=4 * 3600, max_tries=1, keep_result=0),
    ]
    # Every 10 minutes, one 100-text batch. When the quota is out each attempt is a 429 that opens
    # the worker's embedding circuit for user work too, so it must stay rare (#246).
    cron_jobs: ClassVar[list[Any]] = [
        cron(backfill, minute=set(range(0, 60, 10)), timeout=300, keep_result=0),
        # hourly: a deleted account's notebooks are gone within an hour; an idle run is one SELECT
        cron(purge, minute={17}, timeout=600, keep_result=0, unique=True),
    ]
    on_startup = startup
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    max_jobs = 8
    job_timeout = 600
    max_tries = 4
    # arq deletes the shared health key on shutdown; refresh it often so a terminating old pod
    # cannot leave the new one failing its liveness probe for the default hour.
    health_check_interval = 30
