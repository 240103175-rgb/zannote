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
    пока длится длиться бывает делать сделать получить имеет имею могу может
    қалай қандай қанша қашан қайда неге кім не бола ма ме ба бе па пе және немесе үшін
"""
_STOP = frozenset(_STOP_WORDS.split())

# Everyday words people type -> the stem the codes use for the same thing. Full-text search has
# no other way to know that "больничный" is "временная нетрудоспособность" (#286).
_LEGAL_SYNONYMS = {
    "увол": ("расторж",),
    "больничн": ("нетрудосп",),
    "зарплат": ("заработн",),
    "собственному желанию": ("инициатив",),
}
_ENDING = re.compile(
    r"(ами|ями|ого|его|ому|ему|ыми|ими|ах|ях|ам|ям|ом|ем|ов|ев|ей|ой|ый|ий|ая|яя|ое|ее|ые|ие"
    r"|ую|юю|[ыиаяоеуюь])$"
)
# a number means something only as an article reference; in a contract clause it is the clause's
# own value ("14 дней") and would pull in every article that happens to contain it
_ARTICLE_REF = re.compile(r"\b(ст|стать\w*|бап\w*|пункт\w*|глав\w*)\b")

# Full-text candidates are ranked BM25-style: each term counts by how rare it is in this notebook
# (idf), repeats saturate and long chunks are damped (ts_rank, normalization 1). `ts_rank_cd`
# weighs all words alike, so "работник" buried "испытательный" (#286). A term in the article's
# own heading counts extra: that is what the article is about.
HYBRID_SQL = text(
    """
    WITH vec AS (
        SELECT id, 1 - (embedding <=> CAST(:qvec AS vector)) AS sim,
               row_number() OVER (ORDER BY embedding <=> CAST(:qvec AS vector)) AS r
        FROM chunk WHERE notebook_id = :nb AND source_id <> ALL(CAST(:excl AS uuid[]))
          AND CAST(:usevec AS boolean) AND embedding IS NOT NULL
        ORDER BY embedding <=> CAST(:qvec AS vector) LIMIT :k
    ), scope AS MATERIALIZED (  -- `||` unpacks a compressed tsv once instead of once per term
        SELECT id, tsv || ''::tsvector AS tsv FROM chunk
        WHERE notebook_id = :nb AND source_id <> ALL(CAST(:excl AS uuid[]))
    ), term AS (
        SELECT t AS term, to_tsquery('simple', t) AS q FROM unnest(CAST(:terms AS text[])) t
    ), hit AS MATERIALIZED (
        SELECT s.id, t.term, t.q, ts_rank(s.tsv, t.q, 1) AS tf
        FROM scope s JOIN term t ON s.tsv @@ t.q
    ), idf AS (
        SELECT term, ln(1 + ((SELECT count(*) FROM scope) - count(*) + 0.5) / (count(*) + 0.5)) AS w
        FROM hit GROUP BY term
    ), body AS (
        SELECT h.id, sum(i.w * h.tf) AS score
        FROM hit h JOIN idf i USING (term) GROUP BY h.id ORDER BY score DESC, h.id LIMIT 3 * :k
    ), head AS MATERIALIZED (  -- headings are parsed for the shortlist only: that is the slow part
        SELECT b.id, to_tsvector('simple', split_part(c.text, E'\\n', 1)) AS tsv
        FROM body b JOIN chunk c USING (id) WHERE c.text ~ '^(Статья [0-9]|[0-9-]+-бап)'
    ), scored AS (
        SELECT b.id, b.score + coalesce((
            SELECT sum(i.w) FROM head d JOIN term t ON d.tsv @@ t.q JOIN idf i USING (term)
            WHERE d.id = b.id), 0) * :head_bonus AS score
        FROM body b
    ), fts AS (
        SELECT id, NULL::float AS sim, row_number() OVER (ORDER BY score DESC, id) AS r
        FROM scored ORDER BY score DESC, id LIMIT :k
    )
    SELECT 'vec' AS list, v.id, v.r, v.sim FROM vec v
    UNION ALL
    SELECT 'fts' AS list, f.id, f.r, f.sim FROM fts f
    """
)
HEAD_BONUS = 0.03  # about one more occurrence of the term (ts_rank of a single hit is ~0.06)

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


def build_tsquery(query: str) -> str:
    """OR-query of prefix-matched stems; keeps article numbers exact."""
    terms: list[str] = []
    for tok in _WORD.findall(query.lower()):
        if tok.isdigit():
            terms.append(tok)
        elif len(tok) > 2 and tok not in _STOP:
            terms.append(f"{tok[:6]}:*")
    return " | ".join(dict.fromkeys(terms))


def search_terms(query: str) -> list[str]:
    """Prefix terms for the ranked search: short words lose their case ending ("сроком" ->
    "срок"), everyday words also get the term the law uses."""
    low = query.lower()
    keep_numbers = _ARTICLE_REF.search(low) is not None
    terms: list[str] = []
    for tok in _WORD.findall(low):
        if tok.isdigit():
            if keep_numbers:
                terms.append(tok)
        elif len(tok) > 2 and tok not in _STOP:
            stem = _ENDING.sub("", tok) if len(tok) <= 7 else tok
            terms.append(f"{(stem if len(stem) >= 4 else tok)[:6]}:*")
    for everyday, legal in _LEGAL_SYNONYMS.items():
        if everyday in low:
            terms.extend(f"{stem}:*" for stem in legal)
    return list(dict.fromkeys(terms))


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
        await session.execute(text("SET LOCAL hnsw.ef_search = 100"))
        res = await session.execute(
            HYBRID_SQL,
            {
                # No query vector (embedding quota out, #238): full-text search alone.
                "qvec": str(query_vec) if query_vec is not None else None,
                "usevec": query_vec is not None,
                "nb": notebook_id,
                "k": candidates,
                "terms": search_terms(query),
                "head_bonus": HEAD_BONUS,
                "excl": list(exclude_sources or []),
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
