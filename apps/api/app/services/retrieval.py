"""Hybrid retrieval: pgvector (semantic) + Postgres FTS (exact legal terms, article numbers),
fused with Reciprocal Rank Fusion. One SQL round-trip for both candidate lists.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field

from opentelemetry import trace
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

RRF_K = 60
tracer = trace.get_tracer(__name__)
_WORD = re.compile(r"\w+", re.UNICODE)
# Question words carry no legal meaning but appear in hundreds of articles; as OR terms they
# crowd the article that answers out of the full-text top-k (#236). Matched on the whole word.
_STOP_WORDS = """
    как какой какая какое какие каким каких каков сколько когда где куда откуда почему
    зачем что чем чего кто кого кому ли можно нужно надо
    это эта этот эти тот там тут для при над под про без через или либо если чтобы также
    есть был была было были будет быть мне меня мой моя моё мои его её их нас вас наш ваш
    длится длиться бывает делать сделать получить имеет имею могу может
    қалай қандай қанша қашан қайда неге кім не бола ма ме ба бе па пе және немесе үшін
"""
_STOP = frozenset(_STOP_WORDS.split())

HYBRID_SQL = text(
    """
    WITH vec AS (
        SELECT id, 1 - (embedding <=> CAST(:qvec AS vector)) AS sim,
               row_number() OVER (ORDER BY embedding <=> CAST(:qvec AS vector)) AS r
        FROM chunk WHERE notebook_id = :nb AND source_id <> ALL(CAST(:excl AS uuid[]))
          AND CAST(:usevec AS boolean) AND embedding IS NOT NULL
        ORDER BY embedding <=> CAST(:qvec AS vector) LIMIT :k
    ), fts AS (
        SELECT id, NULL::float AS sim,
               row_number() OVER (ORDER BY ts_rank_cd(tsv, q) DESC) AS r
        FROM chunk, to_tsquery('simple', :tsq) q
        WHERE notebook_id = :nb AND source_id <> ALL(CAST(:excl AS uuid[]))
          AND :tsq <> '' AND tsv @@ q
        ORDER BY ts_rank_cd(tsv, q) DESC LIMIT :k
    )
    SELECT 'vec' AS list, v.id, v.r, v.sim FROM vec v
    UNION ALL
    SELECT 'fts' AS list, f.id, f.r, f.sim FROM fts f
    """
)

DETAILS_SQL = text(
    """
    SELECT c.id, c.source_id, c.path, c.text, c.char_start, c.char_end, s.title
    FROM chunk c JOIN source s ON s.id = c.source_id
    WHERE c.id = ANY(:ids)
    """
)


@dataclass
class Retrieved:
    chunk_id: uuid.UUID
    score: float
    source_id: uuid.UUID | None = None
    source_title: str = ""
    path: str = ""
    text: str = ""
    char_start: int = 0
    char_end: int = 0
    in_fts: bool = False
    sim: float | None = None
    ranks: dict[str, int] = field(default_factory=dict)


def query_terms(query: str) -> list[str]:
    """Prefix-matched stems of the meaningful words; article numbers stay exact."""
    terms: list[str] = []
    for tok in _WORD.findall(query.lower()):
        if tok.isdigit():
            terms.append(tok)
        elif len(tok) > 2 and tok not in _STOP:
            terms.append(f"{tok[:6]}:*")
    return list(dict.fromkeys(terms))


def build_tsquery(query: str) -> str:
    """OR-query of prefix-matched stems; keeps article numbers exact."""
    return " | ".join(query_terms(query))


# A term found in more than this share of the notebook's chunks (e.g. «работник» in the Labour
# Code) says nothing about which article answers: ts_rank_cd has no IDF, so such terms drown the
# rare decisive one («испытательный»). They are dropped from the full-text query (#250).
MAX_DF_RATIO = 0.2
MIN_DF_CUTOFF = 5


def select_terms(terms: list[str], df: dict[str, int], total: int) -> list[str]:
    """Keep the terms that discriminate between chunks (pure; unit-tested)."""
    cutoff = max(MAX_DF_RATIO * total, MIN_DF_CUTOFF)
    keep = [t for t in terms if t.isdigit() or df.get(t, 0) <= cutoff]
    if any(not t.isdigit() for t in keep):
        return keep
    rarest = sorted((t for t in terms if not t.isdigit()), key=lambda t: df.get(t, 0))[:2]
    return [t for t in terms if t.isdigit() or t in rarest]


DF_SQL = text(
    """
    SELECT t AS term, (
        SELECT count(*) FROM chunk
        WHERE notebook_id = :nb AND source_id <> ALL(CAST(:excl AS uuid[]))
          AND tsv @@ to_tsquery('simple', t)
    ) AS df
    FROM unnest(CAST(:terms AS text[])) AS t
    """
)
TOTAL_SQL = text(
    "SELECT count(*) FROM chunk WHERE notebook_id = :nb AND source_id <> ALL(CAST(:excl AS uuid[]))"
)


async def discriminating_tsquery(
    session: AsyncSession, notebook_id: uuid.UUID, query: str, excl: list[uuid.UUID]
) -> str:
    terms = query_terms(query)
    if len(terms) <= 2:
        return " | ".join(terms)
    params = {"nb": notebook_id, "excl": excl}
    total = int(await session.scalar(TOTAL_SQL, params) or 0)
    df = {r.term: int(r.df) for r in await session.execute(DF_SQL, {**params, "terms": terms})}
    return " | ".join(select_terms(terms, df, total))


def rrf_fuse(rows: list[tuple[str, uuid.UUID, int, float | None]], top_k: int) -> list[Retrieved]:
    fused: dict[uuid.UUID, Retrieved] = {}
    for lst, cid, rank, sim in rows:
        item = fused.setdefault(cid, Retrieved(chunk_id=cid, score=0.0))
        item.score += 1.0 / (RRF_K + rank)
        item.ranks[lst] = rank
        if lst == "fts":
            item.in_fts = True
        if sim is not None:
            item.sim = sim
    return sorted(fused.values(), key=lambda r: r.score, reverse=True)[:top_k]


def is_sufficient(results: list[Retrieved], min_similarity: float) -> bool:
    """Grounding gate: refuse rather than guess when nothing relevant was retrieved."""
    if not results:
        return False
    best_sim = max((r.sim for r in results if r.sim is not None), default=0.0)
    return any(r.in_fts for r in results) or best_sim >= min_similarity


async def hybrid_search(
    session: AsyncSession,
    notebook_id: uuid.UUID,
    query: str,
    query_vec: list[float] | None,
    *,
    candidates: int,
    top_k: int,
    exclude_sources: list[uuid.UUID] | None = None,
) -> list[Retrieved]:
    with tracer.start_as_current_span("retrieval.hybrid") as span:
        excl = list(exclude_sources or [])
        tsq = await discriminating_tsquery(session, notebook_id, query, excl)
        await session.execute(text("SET LOCAL hnsw.ef_search = 100"))
        res = await session.execute(
            HYBRID_SQL,
            {
                # No query vector (embedding quota out, #238): full-text search alone.
                "qvec": str(query_vec) if query_vec is not None else None,
                "usevec": query_vec is not None,
                "nb": notebook_id,
                "k": candidates,
                "tsq": tsq,
                "excl": excl,
            },
        )
        rows = [(r.list, r.id, int(r.r), r.sim) for r in res]
        fused = rrf_fuse(rows, top_k)
        span.set_attribute("retrieval.candidates", len(rows))
        span.set_attribute("retrieval.returned", len(fused))
        if not fused:
            return []
        details = {
            r.id: r
            for r in await session.execute(DETAILS_SQL, {"ids": [f.chunk_id for f in fused]})
        }
        for f in fused:
            d = details[f.chunk_id]
            f.source_id, f.path, f.text, f.source_title = d.source_id, d.path, d.text, d.title
            f.char_start, f.char_end = d.char_start, d.char_end
        return fused
