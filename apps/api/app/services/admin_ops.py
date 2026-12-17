"""Admin operations (#388): the audit log, legal-metadata completeness and system health.

Health numbers are measured, never estimated: database and Redis round-trips are timed now,
pipeline numbers come from the database (last 24 hours), call counters and circuit states
come from this API process's own Prometheus metrics. What is not measured anywhere is listed
as such instead of being shown as a number. Counts only: no document text, no emails.
"""

from __future__ import annotations

import time
from datetime import UTC, datetime, timedelta
from statistics import median
from typing import Any

from prometheus_client import REGISTRY
from redis.asyncio import Redis
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AdminAudit,
    Answer,
    AppUser,
    Chunk,
    ContractReview,
    LibraryLaw,
    ReviewStatus,
    Source,
    SourceFile,
    SourceStatus,
    WebhookEvent,
)
from app.services import library
from app.services.law_meta import article_meta

META_FIELDS = (
    "official_ref",
    "adopted_on",
    "published_on",
    "effective_on",
    "last_amended_on",
    "meta_source_url",
    "meta_provenance",
)
# audited too, but not "missing" for a law in force: it has no repeal date
AUDITED_FIELDS = (*META_FIELDS, "repealed_on")
NOT_MEASURED = (
    "cloudflare_worker_errors",  # the relay's own logs live in Cloudflare, not here
    "export_failures",  # exports are built in the request; failures are only in the API logs
    "auth_failures",  # failed logins are rate-limited but not counted
    "webhook_failures",  # rejected webhooks return 4xx and are not stored
)


def _jsonable(values: dict[str, Any] | None) -> dict[str, Any] | None:
    if values is None:
        return None
    return {k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in values.items()}


async def record(
    session: AsyncSession,
    actor: AppUser,
    action: str,
    target: str,
    before: dict[str, Any] | None,
    after: dict[str, Any] | None,
) -> None:
    """Store one admin change; the caller commits it together with the change itself."""
    session.add(
        AdminAudit(
            actor_id=actor.id,
            action=action,
            target=target[:200],
            before=_jsonable(before),
            after=_jsonable(after),
        )
    )
    await session.commit()


async def audit_log(session: AsyncSession, limit: int = 100) -> list[dict[str, Any]]:
    rows = await session.execute(
        select(AdminAudit, AppUser.email)
        .join(AppUser, AppUser.id == AdminAudit.actor_id, isouter=True)
        .order_by(AdminAudit.at.desc())
        .limit(limit)
    )
    return [
        {
            "id": a.id,
            "at": a.at,
            "actor": email,
            "action": a.action,
            "target": a.target,
            "before": a.before,
            "after": a.after,
        }
        for a, email in rows.all()
    ]


def meta_snapshot(row: LibraryLaw | None) -> dict[str, Any]:
    out = {k: (getattr(row, k) if row is not None else None) for k in AUDITED_FIELDS}
    out["legal_status"] = (row.legal_status if row is not None else None) or "unknown"
    return out


def _missing(row: LibraryLaw | None) -> list[str]:
    """Official fields still empty; a repeal date counts only for a law marked repealed."""
    missing = [k for k in META_FIELDS if row is None or getattr(row, k) is None]
    status = (row.legal_status if row is not None else None) or "unknown"
    if status == "unknown":
        missing.append("legal_status")
    if status == "repealed" and row is not None and row.repealed_on is None:
        missing.append("repealed_on")
    return missing


async def completeness(session: AsyncSession) -> list[dict[str, Any]]:
    """Per library law: which official fields are still empty and what the stored text shows."""
    out: list[dict[str, Any]] = []
    by_sha = await library._library_sources(session)
    for law in await library.catalog(session):
        src = by_sha.get(library.law_sha(law))
        row = await session.get(LibraryLaw, law.slug)
        missing = _missing(row)
        repealed = amended = 0
        latest = None
        sid = src.id if src is not None and src.status == SourceStatus.ready else None
        chunks = 0
        if sid is not None:
            res = await session.execute(
                select(Chunk.text, Chunk.path).where(Chunk.source_id == sid)
            )
            for body, path in res.all():
                chunks += 1
                m = article_meta(body, path)
                repealed += m.repealed
                if m.amended_on:
                    amended += 1
                    latest = max(latest or m.amended_on, m.amended_on)
        out.append(
            {
                "slug": law.slug,
                "title": law.title,
                "loaded": sid is not None,
                "fragments": chunks,
                "repealed_fragments": repealed,
                "amended_fragments": amended,
                "latest_amendment_in_text": latest,
                "missing": missing,
                "checked_at": row.meta_checked_at if row else None,
                "row": row,
            }
        )
    return out


async def _timed(coro: Any) -> tuple[bool, float]:
    t0 = time.perf_counter()
    try:
        await coro
    except Exception:
        return False, round((time.perf_counter() - t0) * 1000, 1)
    return True, round((time.perf_counter() - t0) * 1000, 1)


def _metric(name: str) -> dict[str, float]:
    """Samples of one metric of this process, keyed by their labels."""
    out: dict[str, float] = {}
    for fam in REGISTRY.collect():
        for s in fam.samples:
            if s.name == name:
                out["/".join(s.labels.values())] = s.value
    return out


async def health(session: AsyncSession, redis: Redis) -> dict[str, Any]:
    since = datetime.now(UTC) - timedelta(hours=24)
    db_ok, db_ms = await _timed(session.execute(text("SELECT 1")))
    redis_ok, redis_ms = await _timed(redis.ping())
    reviews = dict(
        (s.value, n)
        for s, n in (
            await session.execute(
                select(ContractReview.status, func.count())
                .where(ContractReview.created_at >= since)
                .group_by(ContractReview.status)
            )
        ).all()
    )
    durations = [
        (f - c).total_seconds()
        for c, f in (
            await session.execute(
                select(ContractReview.created_at, ContractReview.finished_at).where(
                    ContractReview.created_at >= since,
                    ContractReview.status == ReviewStatus.done,
                    ContractReview.finished_at.is_not(None),
                )
            )
        ).all()
        if f is not None
    ]
    sources = dict(
        (s.value, n)
        for s, n in (
            await session.execute(
                select(Source.status, func.count())
                .where(Source.created_at >= since)
                .where(Source.notebook_id != library.LIBRARY_NOTEBOOK_ID)
                .group_by(Source.status)
            )
        ).all()
    )
    answers = dict(
        (s.value, n)
        for s, n in (
            await session.execute(
                select(Answer.status, func.count())
                .where(Answer.created_at >= since)
                .group_by(Answer.status)
            )
        ).all()
    )
    lat = sorted(
        (await session.scalars(select(Answer.latency_ms).where(Answer.created_at >= since))).all()
    )
    tokens = (
        await session.execute(
            select(
                func.coalesce(func.sum(ContractReview.prompt_tokens), 0),
                func.coalesce(func.sum(ContractReview.completion_tokens), 0),
            ).where(ContractReview.created_at >= since)
        )
    ).one()
    a_tokens = (
        await session.execute(
            select(
                func.coalesce(func.sum(Answer.prompt_tokens), 0),
                func.coalesce(func.sum(Answer.completion_tokens), 0),
            ).where(Answer.created_at >= since)
        )
    ).one()
    files = (
        await session.execute(select(func.count(), func.coalesce(func.sum(SourceFile.size), 0)))
    ).one()
    db_bytes = await session.scalar(text("SELECT pg_database_size(current_database())"))
    hooks = dict(
        (p, n)
        for p, n in (
            await session.execute(
                select(WebhookEvent.provider, func.count())
                .where(WebhookEvent.received_at >= since)
                .group_by(WebhookEvent.provider)
            )
        ).all()
    )
    return {
        "measured_at": datetime.now(UTC),
        "database": {"ok": db_ok, "ms": db_ms, "bytes": int(db_bytes or 0)},
        "redis": {"ok": redis_ok, "ms": redis_ms},
        "reviews_24h": reviews,
        "review_seconds_median_24h": round(median(durations), 1) if durations else None,
        "review_seconds_max_24h": round(max(durations), 1) if durations else None,
        "documents_24h": sources,
        "answers_24h": answers,
        "answer_ms_p50_24h": lat[len(lat) // 2] if lat else None,
        "answer_ms_p95_24h": lat[min(len(lat) - 1, int(len(lat) * 0.95))] if lat else None,
        "tokens_24h": {
            "prompt": int(tokens[0]) + int(a_tokens[0]),
            "completion": int(tokens[1]) + int(a_tokens[1]),
        },
        "stored_originals": {"files": int(files[0]), "bytes": int(files[1])},
        "webhooks_24h": hooks,
        "process_external_calls": _metric("zn_external_calls_total"),
        "process_circuit_open": _metric("zn_circuit_open"),
        "not_measured": list(NOT_MEASURED),
    }
