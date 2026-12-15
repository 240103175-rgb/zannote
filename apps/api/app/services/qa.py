"""Ask a question in a notebook: quota → retrieve → generate → validate → persist."""

from __future__ import annotations

import secrets
import time
import uuid
from typing import Any

import structlog
from opentelemetry import trace
from prometheus_client import Counter, Histogram
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.resilience import CircuitOpenError, RetryableError
from app.integrations.gemini import LLM, LLMRejectedError
from app.models import Answer, AnswerStatus, Channel, Chunk, Citation, Question, Source
from app.schemas import AnswerOut, CitationOut, SentenceOut
from app.services import quota
from app.services.answering import SYSTEM_PROMPT, build_prompt, validate_citations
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

    qvec: list[float] | None
    try:
        qvec = (await llm.embed([text]))[0]
    except (RetryableError, CircuitOpenError, TimeoutError) as exc:
        # Embedding quota/outage must not take Q&A down: answer from full-text search (#238).
        log.warning("query_embed_unavailable", question_id=str(q.id), error=type(exc).__name__)
        qvec = None
    chunks = await hybrid_search(
        session,
        notebook_id,
        text,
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
            gen = await llm.answer(SYSTEM_PROMPT, build_prompt(text, chunks), len(chunks))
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
        except (RetryableError, CircuitOpenError, TimeoutError) as exc:
            log.warning("llm_unavailable", question_id=str(q.id), error=type(exc).__name__)
            status = AnswerStatus.llm_unavailable
        except LLMRejectedError as exc:
            # Provider refused us (key/region/model config): not the user's fault, never a 500.
            log.error("llm_rejected", question_id=str(q.id), code=exc.code, detail=exc.detail)
            status = AnswerStatus.llm_unavailable

    latency_ms = int((time.perf_counter() - started) * 1000)
    ans = Answer(
        question_id=q.id,
        status=status,
        sentences=payload,
        model=model,
        prompt_tokens=pt,
        completion_tokens=ct,
        latency_ms=latency_ms,
    )
    session.add(ans)
    await session.flush()
    scores = {str(c.chunk_id): c.score for c in chunks}
    session.add_all(
        Citation(answer_id=ans.id, sentence_idx=i, chunk_id=uuid.UUID(cid), score=scores[cid])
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
        chunks=len(chunks),
    )
    return await render_answer(session, ans, q)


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
        created_at=ans.created_at,
    )


def new_public_slug() -> str:
    return secrets.token_urlsafe(9)
