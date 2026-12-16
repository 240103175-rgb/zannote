"""Contract review: check every clause of one source against the notebook's other sources.

Pipeline (arq worker): split clauses → embed in batches → hybrid retrieval per clause over the
law sources (the contract itself is excluded) → LLM judge per clause with bounded concurrency →
the same citation validator as answers → persist findings with live progress.

Grounding rules (ADR-0007):
* no relevant norm retrieved  → `not_covered`, and the LLM is not called at all;
* the judge's explanation fails citation validation → downgraded to `not_covered`
  (we never show "conflict" or "compliant" without a verifiable norm behind it);
* LLM unavailable for a clause → asked again after a pause, then `unchecked` (never silently "OK").
"""

from __future__ import annotations

import asyncio
import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import structlog
from fastapi import HTTPException, status
from opentelemetry import trace
from prometheus_client import Counter, Histogram
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.resilience import CircuitOpenError, RetryableError
from app.integrations.gemini import LLM, Judgement, LLMRejectedError
from app.models import (
    Chunk,
    ClauseFinding,
    ContractReview,
    ReviewStatus,
    Source,
    SourceStatus,
    Verdict,
)
from app.schemas import (
    CitationOut,
    FindingOut,
    FindingPatch,
    ReviewDetailOut,
    ReviewOut,
    SentenceOut,
)
from app.services import quota
from app.services.answering import validate_citations
from app.services.clauses import Clause, split_contract
from app.services.ingestion import embed_or_defer
from app.services.retrieval import Retrieved, hybrid_search, is_sufficient

log = structlog.get_logger()
tracer = trace.get_tracer(__name__)
REVIEWS = Counter("zn_reviews_total", "Contract reviews by final status", ["status"])
FINDINGS = Counter("zn_review_findings_total", "Clause verdicts", ["verdict"])
REVIEW_SECONDS = Histogram(
    "zn_review_duration_seconds",
    "Contract review wall time",
    buckets=(1, 2, 5, 10, 20, 40, 80, 160),
)
EMBED_BATCH = 100

SYSTEM_REVIEW = """Ты — юрист по законодательству Республики Казахстан. Проверь ОДИН пункт
договора на соответствие нормам из пронумерованных источников ниже.
verdict:
- "conflict" — пункт противоречит норме или ухудшает положение стороны (например, работника)
  по сравнению с тем, что гарантирует закон: срок, размер, продолжительность или порог в пункте
  хуже, чем установлено нормой;
- "compliant" — ТОЛЬКО если в источниках есть норма, которая прямо регулирует тот же предмет,
  что и пункт (например, длительность испытательного срока, рабочее время, длительность отпуска),
  и пункт ей не противоречит. Общая норма о правах сторон или о договоре в целом не годится;
- "not_covered" — среди источников нет нормы, которая прямо регулирует предмет пункта. Если
  сомневаешься между "compliant" и "not_covered", выбирай "not_covered".
explanation: 1–3 коротких предложения; каждое ссылается на номер(а) источников в поле sources.
Указывай статью и пункт, только если они есть в источнике. Никогда не придумывай номера статей.
quote: дословная цитата из пункта договора, которая нарушает норму; пустая строка, если verdict
не "conflict".
suggestion: если verdict "conflict" — новая редакция ВСЕГО пункта, которая соответствует норме:
сохрани смысл и остальные условия пункта, измени только то, что нарушает норму (срок, размер,
условие). Без ссылок на источники и без пояснений — только текст пункта, готовый для договора.
Если verdict не "conflict" — пустая строка.
Пиши на языке пункта (русский или казахский). Это не юридическая консультация."""
SUGGESTION_MAX = 2000


def build_review_prompt(clause: Clause, chunks: list[Retrieved]) -> str:
    parts = ["Источники:"]
    for i, c in enumerate(chunks, start=1):
        parts.append(f"[{i}] {c.source_title} — {c.path}\n{c.text}")
    parts.append(f"\nПункт договора ({clause.path}):\n{clause.text}")
    return "\n\n".join(parts)


def _norm(s: str) -> str:
    return " ".join(s.split()).lower()


def validate_judgement(
    j: Judgement, clause_text: str, chunks: list[Retrieved], max_dropped_ratio: float
) -> tuple[Verdict, list[dict[str, Any]], str | None]:
    """Apply the product's grounding promise to a clause verdict (pure; unit-tested)."""
    try:
        verdict = Verdict(j.verdict)
    except ValueError:
        verdict = Verdict.not_covered
    if verdict == Verdict.unchecked:
        verdict = Verdict.not_covered
    v = validate_citations(j.explanation, chunks, max_dropped_ratio)
    by_id = {str(c.chunk_id) for c in chunks}
    payload = [
        {"text": s.text, "chunk_ids": s.chunk_ids}
        for s in v.sentences
        if all(cid in by_id for cid in s.chunk_ids)
    ]
    if verdict in (Verdict.conflict, Verdict.compliant) and (v.refused or not payload):
        return Verdict.not_covered, [], None
    quote = j.quote.strip() if verdict == Verdict.conflict else ""
    if quote and _norm(quote) not in _norm(clause_text):
        quote = ""  # the model paraphrased instead of quoting — don't show a fake quote
    return verdict, payload if not v.refused else [], quote or None


def clean_suggestion(verdict: Verdict, suggestion: str, clause_text: str) -> str | None:
    """A rewrite is shown only for a validated conflict, and only if it changes the clause."""
    text = suggestion.strip()
    if verdict != Verdict.conflict or not text or _norm(text) == _norm(clause_text):
        return None
    return text[:SUGGESTION_MAX]


async def start_review(
    session: AsyncSession,
    *,
    notebook_id: uuid.UUID,
    user_id: uuid.UUID,
    source_id: uuid.UUID,
) -> ContractReview:
    source = await session.get(Source, source_id)
    if source is None or source.notebook_id != notebook_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "source_not_found")
    if source.status != SourceStatus.ready:
        raise HTTPException(status.HTTP_409_CONFLICT, "source_not_ready")
    laws = await session.scalar(
        select(func.count())
        .select_from(Source)
        .where(
            Source.notebook_id == notebook_id,
            Source.id != source_id,
            Source.status == SourceStatus.ready,
        )
    )
    if not laws:
        raise HTTPException(status.HTTP_409_CONFLICT, "no_law_sources")
    await quota.consume_review(session, user_id)
    review = ContractReview(notebook_id=notebook_id, source_id=source_id, user_id=user_id)
    session.add(review)
    await session.commit()
    return review


async def _judge(
    llm: LLM,
    sem: asyncio.Semaphore,
    clause: Clause,
    chunks: list[Retrieved],
    deadline: float | None = None,
) -> tuple[Clause, list[Retrieved], Judgement | None]:
    async with sem:
        t0 = time.perf_counter()
        if deadline is not None and t0 > deadline:
            return clause, chunks, None
        try:
            j = await llm.review_clause(
                SYSTEM_REVIEW,
                build_review_prompt(clause, chunks),
                clause.text,
                [(c.path, c.text) for c in chunks],
            )
        except (RetryableError, CircuitOpenError, TimeoutError, httpx.TransportError) as exc:
            log.warning(
                "review_clause_unanswered",
                ord=clause.ord,
                ms=int((time.perf_counter() - t0) * 1000),
                error=type(exc).__name__,
            )
            return clause, chunks, None
    log.info(
        "review_clause_judged",
        ord=clause.ord,
        ms=int((time.perf_counter() - t0) * 1000),
        verdict=j.verdict,
        chunks=len(chunks),
    )
    return clause, chunks, j


async def _prepare(
    session: AsyncSession, review: ContractReview, settings: Settings
) -> list[Clause]:
    source = await session.get(Source, review.source_id)
    clauses = split_contract(source.raw_text or "") if source else []
    if not clauses:
        raise ValueError("no_clauses_found")
    # idempotent on worker retry: start from a clean slate
    await session.execute(delete(ClauseFinding).where(ClauseFinding.review_id == review.id))
    review.prompt_tokens = review.completion_tokens = 0
    review.truncated = len(clauses) > settings.review_max_clauses
    clauses = clauses[: settings.review_max_clauses]
    review.status, review.clause_total, review.clause_done = ReviewStatus.running, len(clauses), 0
    await session.commit()
    return clauses


async def _retrieve(
    session: AsyncSession,
    llm: LLM,
    settings: Settings,
    review: ContractReview,
    clauses: list[Clause],
) -> list[tuple[Clause, list[Retrieved]]]:
    """Embed + retrieve per clause; clauses with no relevant norm are settled immediately."""
    # Quota out → no vectors, full-text retrieval only: the review must not wait on it (#246).
    vectors = await embed_or_defer(llm, [c.text for c in clauses])
    to_judge: list[tuple[Clause, list[Retrieved]]] = []
    for clause, vec in zip(clauses, vectors, strict=True):
        chunks = await hybrid_search(
            session,
            review.notebook_id,
            clause.text,
            vec,
            candidates=settings.retrieval_candidates,
            top_k=settings.review_top_k,
            exclude_sources=[review.source_id],
        )
        if is_sufficient(chunks, settings.min_similarity):
            to_judge.append((clause, chunks))
        else:
            _add(session, review, clause, Verdict.not_covered, [], None)
    review.clause_done = len(clauses) - len(to_judge)
    await session.commit()
    return to_judge


async def _judge_round(
    session: AsyncSession,
    llm: LLM,
    settings: Settings,
    review: ContractReview,
    to_judge: list[tuple[Clause, list[Retrieved]]],
    deadline: float | None,
) -> list[tuple[Clause, list[Retrieved]]]:
    """Judge clauses concurrently and store the verdicts; returns the clauses with no answer."""
    unanswered: list[tuple[Clause, list[Retrieved]]] = []
    sem = asyncio.Semaphore(settings.review_concurrency)
    tasks = [asyncio.create_task(_judge(llm, sem, c, ch, deadline)) for c, ch in to_judge]
    for fut in asyncio.as_completed(tasks):
        clause, chunks, j = await fut
        if j is None:
            unanswered.append((clause, chunks))
            continue
        review.model = j.model
        review.prompt_tokens += j.prompt_tokens
        review.completion_tokens += j.completion_tokens
        verdict, payload, quote = validate_judgement(
            j, clause.text, chunks, settings.max_dropped_sentence_ratio
        )
        suggestion = clean_suggestion(verdict, j.suggestion, clause.text)
        _add(session, review, clause, verdict, payload, quote, suggestion)
        # every finding is stored as it lands: the user sees progress, a crash loses nothing
        review.clause_done += 1
        await session.commit()
    return unanswered


async def _judge_all(
    session: AsyncSession,
    llm: LLM,
    settings: Settings,
    review: ContractReview,
    to_judge: list[tuple[Clause, list[Retrieved]]],
) -> int:
    """Judge every clause; returns how many stayed unchecked (model unavailable).

    Gemini overloads last seconds to minutes and a few failures open the circuit breaker, so
    clauses without an answer are asked again once it can close (#303). No retry starts after
    the budget, which keeps the review inside the worker's job timeout.
    """
    deadline = time.perf_counter() + settings.review_retry_budget_s
    pending = await _judge_round(session, llm, settings, review, to_judge, None)
    for attempt in range(1, settings.review_retry_rounds + 1):
        if not pending or time.perf_counter() + settings.review_retry_wait_s > deadline:
            break
        log.info("review_retry", review_id=str(review.id), attempt=attempt, clauses=len(pending))
        await asyncio.sleep(settings.review_retry_wait_s)
        pending = await _judge_round(session, llm, settings, review, pending, deadline)
    for clause, _ in pending:
        _add(session, review, clause, Verdict.unchecked, [], None)
    review.clause_done += len(pending)
    await session.commit()
    return len(pending)


async def run_review(
    session: AsyncSession, llm: LLM, settings: Settings, review_id: uuid.UUID
) -> ReviewStatus:
    review = await session.get(ContractReview, review_id)
    if review is None or review.status == ReviewStatus.done:
        return ReviewStatus.failed if review is None else review.status
    started = time.perf_counter()
    with tracer.start_as_current_span("review.run") as span:
        try:
            clauses = await _prepare(session, review, settings)
            span.set_attribute("review.clauses", len(clauses))
            to_judge = await _retrieve(session, llm, settings, review, clauses)
            unchecked = await _judge_all(session, llm, settings, review, to_judge)
            if to_judge and unchecked == len(to_judge):
                # the model checked nothing: a report of only "не проверен" is not a review,
                # so fail it and give the quota unit back (#246)
                raise RetryableError("all_clauses_unchecked")
            review.clause_done = len(clauses)
            review.status = ReviewStatus.done
        except (
            ValueError,
            RetryableError,
            CircuitOpenError,
            TimeoutError,
            LLMRejectedError,
        ) as exc:
            await session.rollback()
            await session.refresh(review)
            reason = str(exc)[:200] if isinstance(exc, ValueError) else "llm_unavailable"
            if isinstance(exc, LLMRejectedError):
                log.error(
                    "llm_rejected", review_id=str(review.id), code=exc.code, detail=exc.detail
                )
            review.status, review.error = ReviewStatus.failed, reason
            await quota.refund_review(session, review.user_id, _period(review))
        review.finished_at = datetime.now(UTC)
        await session.commit()

    REVIEWS.labels(review.status.value).inc()
    REVIEW_SECONDS.observe(time.perf_counter() - started)
    log.info(
        "review_finished",
        review_id=str(review.id),
        status=review.status.value,
        clauses=review.clause_total,
        prompt_tokens=review.prompt_tokens,
    )
    return review.status


def _add(
    session: AsyncSession,
    review: ContractReview,
    clause: Clause,
    verdict: Verdict,
    explanation: list[dict[str, Any]],
    quote: str | None,
    suggestion: str | None = None,
) -> None:
    FINDINGS.labels(verdict.value).inc()
    session.add(
        ClauseFinding(
            review_id=review.id,
            ord=clause.ord,
            path=clause.path,
            clause_text=clause.text,
            char_start=clause.char_start,
            char_end=clause.char_end,
            verdict=verdict,
            explanation=explanation,
            quote=quote,
            suggestion=suggestion,
        )
    )


async def _counts(
    session: AsyncSession, review_ids: list[uuid.UUID]
) -> dict[uuid.UUID, dict[str, int]]:
    out: dict[uuid.UUID, dict[str, int]] = {rid: {} for rid in review_ids}
    if not review_ids:
        return out
    rows = await session.execute(
        select(ClauseFinding.review_id, ClauseFinding.verdict, func.count())
        .where(ClauseFinding.review_id.in_(review_ids))
        .group_by(ClauseFinding.review_id, ClauseFinding.verdict)
    )
    for rid, verdict, n in rows:
        out[rid][verdict.value] = int(n)
    return out


def _summary(review: ContractReview, title: str, counts: dict[str, int]) -> dict[str, Any]:
    return {
        "id": review.id,
        "source_id": review.source_id,
        "source_title": title,
        "status": review.status,
        "clause_total": review.clause_total,
        "clause_done": review.clause_done,
        "truncated": review.truncated,
        "conflicts": counts.get("conflict", 0),
        "compliant": counts.get("compliant", 0),
        "not_covered": counts.get("not_covered", 0),
        "unchecked": counts.get("unchecked", 0),
        "error": review.error,
        "created_at": review.created_at,
        "finished_at": review.finished_at,
    }


def _period(review: ContractReview) -> str:
    return review.created_at.astimezone(UTC).strftime("%Y%m")


async def expire_if_stale(
    session: AsyncSession, review: ContractReview, settings: Settings
) -> None:
    """A worker killed mid-run (OOM, node drain, job_timeout cancel) never reaches the except
    in run_review, so the review would stay queued/running and the UI would poll forever."""
    if review.status not in (ReviewStatus.queued, ReviewStatus.running):
        return
    if datetime.now(UTC) - review.created_at < timedelta(seconds=settings.review_stale_after_s):
        return
    review.status, review.error = ReviewStatus.failed, "timed_out"
    review.finished_at = datetime.now(UTC)
    await quota.refund_review(session, review.user_id, _period(review))
    await session.commit()
    REVIEWS.labels("timed_out").inc()
    log.warning("review_timed_out", review_id=str(review.id))


async def list_reviews(
    session: AsyncSession, notebook_id: uuid.UUID, limit: int
) -> list[ReviewOut]:
    rows = (
        await session.execute(
            select(ContractReview, Source.title)
            .join(Source, Source.id == ContractReview.source_id)
            .where(ContractReview.notebook_id == notebook_id)
            .order_by(ContractReview.created_at.desc())
            .limit(limit)
        )
    ).all()
    for r, _ in rows:
        await expire_if_stale(session, r, get_settings())
    counts = await _counts(session, [r.id for r, _ in rows])
    return [ReviewOut(**_summary(r, title, counts[r.id])) for r, title in rows]


async def render_review(session: AsyncSession, review: ContractReview) -> ReviewDetailOut:
    await expire_if_stale(session, review, get_settings())
    title = await session.scalar(select(Source.title).where(Source.id == review.source_id)) or ""
    findings = list(
        await session.scalars(
            select(ClauseFinding)
            .where(ClauseFinding.review_id == review.id)
            .order_by(ClauseFinding.ord)
        )
    )
    ids = {uuid.UUID(c) for f in findings for s in f.explanation for c in s["chunk_ids"]}
    info: dict[uuid.UUID, Any] = {}
    if ids:
        rows = await session.execute(
            select(Chunk.id, Chunk.source_id, Chunk.path, Chunk.text, Source.title)
            .join(Source, Source.id == Chunk.source_id)
            .where(Chunk.id.in_(ids))
        )
        info = {r.id: r for r in rows}
    counts: dict[str, int] = {}
    for f in findings:
        counts[f.verdict.value] = counts.get(f.verdict.value, 0) + 1
    return ReviewDetailOut(
        **_summary(review, title, counts),
        findings=[
            FindingOut(
                id=f.id,
                ord=f.ord,
                path=f.path,
                clause_text=f.clause_text,
                char_start=f.char_start,
                char_end=f.char_end,
                verdict=f.verdict,
                quote=f.quote,
                suggestion=f.suggestion,
                decision=f.decision or "open",
                note=f.note,
                decided_at=f.decided_at,
                explanation=[
                    SentenceOut(
                        text=s["text"],
                        citations=[
                            CitationOut(
                                chunk_id=info[cid].id,
                                source_id=info[cid].source_id,
                                source_title=info[cid].title,
                                path=info[cid].path,
                                snippet=info[cid].text[:240],
                            )
                            for cid in (uuid.UUID(c) for c in s["chunk_ids"])
                            if cid in info
                        ],
                    )
                    for s in f.explanation
                ],
            )
            for f in findings
        ],
    )


class FindingNotFoundError(LookupError):
    """No such finding in this review of this notebook."""


async def decide_finding(
    session: AsyncSession,
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    finding_id: uuid.UUID,
    patch: FindingPatch,
) -> ContractReview:
    """Record the user's call on a finding and/or their note (#273). The caller checks the role."""
    row = (
        await session.execute(
            select(ClauseFinding, ContractReview)
            .join(ContractReview, ContractReview.id == ClauseFinding.review_id)
            .where(
                ClauseFinding.id == finding_id,
                ClauseFinding.review_id == review_id,
                ContractReview.notebook_id == notebook_id,
            )
        )
    ).one_or_none()
    if row is None:
        raise FindingNotFoundError(finding_id)
    finding, review = row
    if patch.decision is not None:
        finding.decision = None if patch.decision == "open" else patch.decision
        finding.decided_at = None if patch.decision == "open" else datetime.now(UTC)
    if patch.note is not None:
        finding.note = patch.note.strip() or None
    await session.commit()
    return review
