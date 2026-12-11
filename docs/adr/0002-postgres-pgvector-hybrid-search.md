# ADR-0002: Hybrid retrieval inside Postgres (pgvector + FTS + RRF)
Status: accepted · 2026-12-11

**Context.** Legal questions mix semantics ("уволить на больничном") with exact tokens
("статья 54", "52-бап"). We need both, plus transactional consistency with notebooks, roles and
quotas, and the team is four students with six days.

**Decision.** Store chunks in Postgres 16 with `pgvector` (HNSW, cosine) and a generated
`tsvector`; run both candidate lists in one SQL round-trip and fuse them with Reciprocal Rank
Fusion (k = 60). No separate vector database.

**Consequences.** One datastore to back up, secure and load-test; membership filters
(`notebook_id`) live in the same query (no cross-store IDOR gaps). FTS uses the `simple` config
with prefix stems because Postgres ships no Kazakh stemmer. Revisit when chunk count passes
~50M or p95 retrieval exceeds 150 ms at the 100K tier.
