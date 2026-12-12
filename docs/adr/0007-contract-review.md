# ADR-0007: Contract review = per-clause retrieval + judge, behind the same citation gate
Status: accepted · 2026-12-12

**Context.** A free state AI chat bot on adilet.zan.kz already answers general legal questions
with links to norms. ZanNote's differentiation is checking the user's *own* contract against the
law. Sending the whole contract and the whole code to the LLM in one prompt is cheap to build but
gives unverifiable, unstructured output and fails on long documents.

**Decision.**
1. Split the contract into clauses with exact offsets (`services/clauses.py`: hierarchical
   numbering `1.`, `1.1.`, headings become context paths; paragraph fallback; long clauses split
   on sentence boundaries; cap 60 clauses per review → `truncated`).
2. Per clause: embed (batched) → hybrid retrieval over the notebook **excluding the contract
   itself** → no relevant norm ⇒ `not_covered` **without an LLM call**.
3. Otherwise one structured LLM call per clause (`verdict`, `explanation[{text, sources}]`,
   `quote`), concurrency 4 with the existing retry/circuit-breaker policy.
4. The explanation goes through the **same validator as answers** (ADR-0005). A `conflict` or
   `compliant` verdict without valid citations is downgraded to `not_covered`; a quote that is not
   verbatim in the clause is dropped; an LLM failure is `unchecked` — never "OK".
5. Runs in the arq worker; the API returns 202 and the UI polls `clause_done / clause_total`.
6. Offline mode (`ZN_LLM_MODE=fake`) uses a deterministic numeric-limit judge (hours, days,
   months vs "не должна превышать / не менее") so CI, E2E and load tests exercise the full
   pipeline without keys. It returns `not_covered` for anything it cannot check.

**Consequences.** Cost is linear in clauses (≈ 60 calls for a long contract; ~5 sources each),
bounded by the clause cap and the monthly review quota (Free 3 / Pro 50 / Team 300). Recall is
traded for zero unverifiable findings — the same trade as answers. Labelled evals
(`evals/review_run.py`) gate numeric recall = 1.0 and 0 false conflicts in CI; full
recall/precision is measured with `--live` and reported in the benchmark.
