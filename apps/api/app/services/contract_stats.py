"""Contract analytics (#352): counted from stored reviews and findings, nothing estimated.

Scope: reviews the user started, not in the trash, in notebooks that still exist.
"""

from __future__ import annotations

import uuid
from collections import Counter
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ClauseFinding, ContractReview, Notebook, ReviewStatus, UsageCounter
from app.schemas import ReviewStatsOut

ACTIONABLE = ("conflict",)  # a finding the user is expected to decide on


def _actionable(kind: str, verdict: str) -> bool:
    return kind == "missing" or verdict in ACTIONABLE


async def stats(session: AsyncSession, user_id: uuid.UUID, days: int) -> ReviewStatsOut:
    stmt = (
        select(ContractReview)
        .join(Notebook, Notebook.id == ContractReview.notebook_id)
        .where(
            ContractReview.user_id == user_id,
            ContractReview.deleted_at.is_(None),
            Notebook.deleted_at.is_(None),
        )
    )
    since = None
    if days > 0:
        since = datetime.now(UTC) - timedelta(days=days)
        stmt = stmt.where(ContractReview.created_at >= since)
    reviews = list(await session.scalars(stmt))
    ids = [r.id for r in reviews]
    rows = (
        (
            await session.execute(
                select(
                    ClauseFinding.review_id,
                    ClauseFinding.kind,
                    ClauseFinding.verdict,
                    ClauseFinding.severity,
                    ClauseFinding.category,
                    ClauseFinding.decision,
                ).where(ClauseFinding.review_id.in_(ids))
            )
        ).all()
        if ids
        else []
    )
    sev: Counter[str] = Counter()
    cat: Counter[str] = Counter()
    dec: Counter[str] = Counter()
    open_in: set[uuid.UUID] = set()
    actionable = decided = 0
    for r in rows:
        if not _actionable(r.kind, r.verdict.value):
            continue
        actionable += 1
        sev[r.severity or "medium"] += 1
        cat[r.category or "other"] += 1
        d = r.decision or "open"
        dec[d] += 1
        if d == "open":
            open_in.add(r.review_id)
        else:
            decided += 1
    status = Counter(r.status for r in reviews)
    per_day = Counter(r.created_at.astimezone(UTC).strftime("%Y-%m-%d") for r in reviews)
    period = datetime.now(UTC).strftime("%Y%m")
    usage = await session.get(UsageCounter, (user_id, period))
    return ReviewStatsOut(
        days=days,
        total=len(reviews),
        done=status[ReviewStatus.done],
        running=status[ReviewStatus.queued] + status[ReviewStatus.running],
        failed=status[ReviewStatus.failed],
        unfinished=sum(1 for r in reviews if r.status == ReviewStatus.done and r.id in open_in),
        completion_rate=round(decided / actionable, 3) if actionable else None,
        by_severity=dict(sev),
        by_category=dict(cat.most_common(8)),
        by_decision=dict(dec),
        by_type=dict(Counter(r.contract_type or "other" for r in reviews)),
        per_day=sorted(per_day.items()),
        ai_tokens=sum(r.prompt_tokens + r.completion_tokens for r in reviews),
        reviews_this_month=usage.reviews if usage else 0,
        questions_this_month=usage.questions if usage else 0,
    )
