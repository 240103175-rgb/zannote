"""Ask a question in a notebook: quota → retrieve → generate → validate → persist."""

from __future__ import annotations

import asyncio
import secrets
import time
import uuid
from typing import Any

import httpx
import structlog
from opentelemetry import trace
from prometheus_client import Counter, Histogram
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.resilience import CircuitOpenError, RetryableError
from app.integrations.gemini import LLM, Generation, LLMRejectedError
from app.models import Answer, AnswerStatus, Channel, Chunk, Citation, Question, Source
from app.schemas import AnswerOut, CitationOut, SentenceOut
from app.services import quota
from app.services.answering import SYSTEM_PROMPT, build_prompt, validate_citations
from app.services.law_meta import article_meta
from app.services.retrieval import Retrieved, hybrid_search, is_sufficient

log = structlog.get_logger()
tracer = trace.get_tracer(__name__)
ANSWERS = Counter("zn_answers_total", "Answers by status", ["status", "channel"])
ANSWER_LATENCY = Histogram(
    "zn_answer_latency_seconds",
    "End-to-end answer latency",
    buckets=(0.25, 0.5, 1, 2, 4, 6, 8, 12, 20),
)
LLM_TOKENS = Counter("zn_llm_tokens_total", "LLM tokens", ["kind"])


def detect_lang(text: str) -> str:
    return "kk" if any(ch in text for ch in "әғқңөұүһі") else "ru"


def _sentences_payload(validated: list[Any], by_id: dict[str, Retrieved]) -> list[dict[str, Any]]:
    return [
        {"text": s.text, "chunk_ids": s.chunk_ids}
        for s in validated
        if all(cid in by_id for cid in s.chunk_ids)
    ]


async def ask(
    session: AsyncSession,
    llm: LLM,
    settings: Settings,
    *,
    notebook_id: uuid.UUID,
    user_id: uuid.UUID,
    text: str,
    channel: Channel = Channel.web,
) -> AnswerOut:
    started = time.perf_counter()
    await quota.consume_question(session, user_id)
    q = Question(
        notebook_id=notebook_id, user_id=user_id, text=text, lang=detect_lang(text), channel=channel
    )
    session.add(q)
    await session.flush()

    reused = await _reuse(session, q)
    if reused is not None:
        payload, scores, model = reused
        status, pt, ct = AnswerStatus.ok, 0, 0
        log.info("answer_reused", question_id=str(q.id))
    else:
        status, payload, model, pt, ct, scores = await _generate(session, llm, settings, q)

    # the model never answered: the user got nothing, so the question is not counted (#307)
    refunded = status == AnswerStatus.llm_unavailable
    if refunded:
        await quota.refund_question(session, user_id)
    latency_ms = int((time.perf_counter() - started) * 1000)
    ans = Answer(
        question_id=q.id,
        status=status,
        sentences=payload,
        model=model,
        prompt_tokens=pt,
        completion_tokens=ct,
        latency_ms=latency_ms,
        quota_refunded=refunded,
    )
    session.add(ans)
    await session.flush()
    session.add_all(
        Citation(
            answer_id=ans.id, sentence_idx=i, chunk_id=uuid.UUID(cid), score=scores.get(cid, 0.0)
        )
        for i, s in enumerate(payload)
        for cid in s["chunk_ids"]
    )
    await session.commit()

    ANSWERS.labels(status.value, channel.value).inc()
    ANSWER_LATENCY.observe(latency_ms / 1000)
    LLM_TOKENS.labels("prompt").inc(pt)
    LLM_TOKENS.labels("completion").inc(ct)
    log.info(
        "answer_created",
        answer_id=str(ans.id),
        status=status.value,
        latency_ms=latency_ms,
        chunks=len(scores),
    )
    return await render_answer(session, ans, q)


def _normalize(text: str) -> str:
    return " ".join(text.lower().split()).rstrip("?!.… ")


async def _reuse(
    session: AsyncSession, q: Question
) -> tuple[list[dict[str, Any]], dict[str, float], str] | None:
    """A stored ok answer to the same question in this notebook, if it is still valid.

    Saves the provider quota (free Gemini tier) for repeated questions (#255). Valid only if no
    document was added to the notebook after it and every chunk it cites still exists.
    """
    key = _normalize(q.text)
    newest_source = select(func.max(Source.created_at)).where(Source.notebook_id == q.notebook_id)
    rows = await session.execute(
        select(Answer)
        .join(Question, Question.id == Answer.question_id)
        .where(
            Question.notebook_id == q.notebook_id,
            Question.id != q.id,
            Answer.status == AnswerStatus.ok,
            Answer.created_at > newest_source.scalar_subquery(),
        )
        .order_by(Answer.created_at.desc())
        .limit(50)
        .add_columns(Question.text)
    )
    for prev, prev_text in rows:
        if _normalize(prev_text) != key:
            continue
        cites = list(await session.scalars(select(Citation).where(Citation.answer_id == prev.id)))
        ids = {s for sent in prev.sentences for s in sent["chunk_ids"]}
        alive = await session.scalar(
            select(func.count()).select_from(Chunk).where(Chunk.id.in_([uuid.UUID(i) for i in ids]))
        )
        if not ids or alive != len(ids):
            return None
        return prev.sentences, {str(c.chunk_id): c.score for c in cites}, prev.model
    return None


# the model did not answer (overload, outage, open breaker, dropped connection): worth asking again
_UNAVAILABLE = (RetryableError, CircuitOpenError, TimeoutError, httpx.TransportError)


def retry_fits(elapsed_s: float, attempt_s: float, wait_s: float, budget_s: float) -> bool:
    """Ask again only if a second attempt as long as the failed one ends inside the budget."""
    return elapsed_s + wait_s + attempt_s <= budget_s


async def _answer_with_retry(
    llm: LLM, settings: Settings, q: Question, chunks: list[Retrieved]
) -> Generation:
    """Gemini overloads last seconds (#307): one more try after a pause, if it still fits."""
    prompt = build_prompt(q.text, chunks)
    started = time.perf_counter()
    try:
        return await llm.answer(SYSTEM_PROMPT, prompt, len(chunks))
    except _UNAVAILABLE as exc:
        attempt_s = time.perf_counter() - started
        wait, budget = settings.answer_retry_wait_s, settings.answer_budget_s
        if not retry_fits(attempt_s, attempt_s, wait, budget):
            raise
        log.info(
            "answer_retry",
            question_id=str(q.id),
            error=type(exc).__name__,
            ms=int(attempt_s * 1000),
        )
    await asyncio.sleep(wait)
    remaining = budget - (time.perf_counter() - started)
    return await asyncio.wait_for(llm.answer(SYSTEM_PROMPT, prompt, len(chunks)), remaining)


async def _generate(
    session: AsyncSession, llm: LLM, settings: Settings, q: Question
) -> tuple[AnswerStatus, list[dict[str, Any]], str, int, int, dict[str, float]]:
    """Retrieve → generate → validate. Returns status, sentences, model, tokens, chunk scores."""
    qvec: list[float] | None
    try:
        qvec = (await llm.embed([q.text]))[0]
    except (RetryableError, CircuitOpenError, TimeoutError) as exc:
        # Embedding quota/outage must not take Q&A down: answer from full-text search (#238).
        log.warning("query_embed_unavailable", question_id=str(q.id), error=type(exc).__name__)
        qvec = None
    chunks = await hybrid_search(
        session,
        q.notebook_id,
        q.text,
        qvec,
        candidates=settings.retrieval_candidates,
        top_k=settings.retrieval_top_k,
    )
    status, payload, model, pt, ct = AnswerStatus.insufficient_context, [], "none", 0, 0
    if not is_sufficient(chunks, settings.min_similarity):
        log.info(
            "retrieval_insufficient",
            question_id=str(q.id),
            chunks=len(chunks),
            fts_hits=sum(1 for c in chunks if c.in_fts),
            best_sim=round(max((c.sim or 0.0 for c in chunks), default=0.0), 3),
        )
    else:
        try:
            gen = await _answer_with_retry(llm, settings, q, chunks)
            model, pt, ct = gen.model, gen.prompt_tokens, gen.completion_tokens
            v = validate_citations(gen.sentences, chunks, settings.max_dropped_sentence_ratio)
            if v.refused:
                # Counts only: never the question or document text (AGENTS.md rule 7).
                log.info(
                    "answer_refused",
                    question_id=str(q.id),
                    reason=v.reason,
                    model_sentences=len(gen.sentences),
                    dropped=v.dropped,
                    chunks=len(chunks),
                )
            else:
                status = AnswerStatus.ok
                payload = _sentences_payload(v.sentences, {str(c.chunk_id): c for c in chunks})
        except _UNAVAILABLE as exc:
            log.warning("llm_unavailable", question_id=str(q.id), error=type(exc).__name__)
            status = AnswerStatus.llm_unavailable
        except LLMRejectedError as exc:
            # Provider refused us (key/region/model config): not the user's fault, never a 500.
            log.error("llm_rejected", question_id=str(q.id), code=exc.code, detail=exc.detail)
            status = AnswerStatus.llm_unavailable
    return status, payload, model, pt, ct, {str(c.chunk_id): c.score for c in chunks}


async def render_answer(session: AsyncSession, ans: Answer, q: Question) -> AnswerOut:
    ids = {uuid.UUID(c) for s in ans.sentences for c in s["chunk_ids"]}
    rows: Any = (
        await session.execute(
            select(Chunk.id, Chunk.source_id, Chunk.path, Chunk.text, Source.title)
            .join(Source, Source.id == Chunk.source_id)
            .where(Chunk.id.in_(ids))
        )
        if ids
        else []
    )
    info = {r.id: r for r in rows}
    sentences = [
        SentenceOut(
            text=s["text"],
            citations=[
                CitationOut(
                    chunk_id=info[cid].id,
                    source_id=info[cid].source_id,
                    source_title=info[cid].title,
                    path=info[cid].path,
                    snippet=info[cid].text[:240],
                    **_status(info[cid].text, info[cid].path),
                )
                for cid in (uuid.UUID(c) for c in s["chunk_ids"])
                if cid in info
            ],
        )
        for s in ans.sentences
    ]
    return AnswerOut(
        id=ans.id,
        question_id=q.id,
        question=q.text,
        status=ans.status,
        sentences=sentences,
        latency_ms=ans.latency_ms,
        public_slug=ans.public_slug,
        quota_refunded=ans.quota_refunded,
        created_at=ans.created_at,
    )


def new_public_slug() -> str:
    return secrets.token_urlsafe(9)


def _status(text: str, path: str) -> dict[str, object]:
    m = article_meta(text, path)
    return {"repealed": m.repealed, "amended_on": m.amended_on}
