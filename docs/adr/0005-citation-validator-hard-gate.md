# ADR-0005: Citation validation is a hard gate, not a prompt instruction
Status: accepted · 2026-12-11

**Decision.** The LLM returns structured sentences with source numbers. Code then drops any
sentence that cites unknown sources or mentions an article number missing from its cited
chunks, and refuses the whole answer if > 30 % of sentences are dropped. With no relevant
retrieval, no LLM call is made (`insufficient_context`).

**Consequences.** Some correct-but-uncited sentences are lost (lower recall) in exchange for
zero hallucinated article numbers. That trade is the product. Guarded by unit tests,
golden-set evals and the red-team probe.
