---
name: zannote-invariants
description: Domain-invariants reviewer for ZanNote. Use whenever a change touches answers/citations, notebook membership or roles, quotas/billing, webhooks, or DB migrations — and always in the orchestrator's eng_review and qa nodes. Checks the five invariants in docs/specs/DATA_MODEL.md statically (code) and dynamically (SQL against a dev DB).
---

# ZanNote domain-invariants reviewer

ZanNote sells one promise: **every answer sentence is backed by a citation the user is allowed to see.**
These invariants protect that promise and the billing model. A PR that weakens any of them is a
blocker even if all tests pass.

## When to run
- Any diff under `apps/api/app/{services,api,models.py}` or `apps/api/migrations/`.
- Before approving a spec in `docs/specs/features/` that changes answers, sharing, quotas or webhooks.
- After a prod incident involving wrong citations or access.

## Workflow
1. Read `docs/specs/DATA_MODEL.md` §Invariants (the source of truth, do not paraphrase from memory).
2. Static check (no DB needed):
   `uv run --project apps/api python .claude/skills/zannote-invariants/scripts/check_invariants.py --static`
   It fails if a route with a `notebook_id`/`answer_id`/`chunk_id` path parameter does not call
   `require_role(...)` or an explicit ownership check, or if `qa.py` persists an `ok` answer
   without going through `validate_citations`.
3. Dynamic check against dev DB (read-only SQL):
   `ZN_DATABASE_URL=... uv run --project apps/api python .claude/skills/zannote-invariants/scripts/check_invariants.py --sql`
4. Walk the checklist below against the diff. For each item answer *holds / broken / n.a.* with a file:line.
5. Report as a table. Any *broken* → verdict `fail` with the minimal fix.

## Checklist
| # | Invariant | What to look for in the diff |
|---|---|---|
| I1 | Citation ⊂ same notebook | joins from `citation` → `chunk.notebook_id` must equal `question.notebook_id`; retrieval SQL must filter `WHERE notebook_id = :nb` |
| I2 | `ok` answer ⇒ ≥1 citation per sentence | no code path sets `AnswerStatus.ok` except after `validate_citations(...).refused is False` |
| I3 | Viewer cannot mutate sources | source/notebook mutations use `require_role(..., Role.editor)` or `owner` |
| I4 | Quota check-and-increment is atomic | `consume_question` uses `SELECT … FOR UPDATE` in the same transaction as the insert |
| I5 | Webhook side effect ⇔ idempotency row | `webhook_event` insert and side effect share one `commit()`; duplicates return early |
| I6 | No hallucinated article numbers | `ARTICLE_MENTION` validation not bypassed; new languages add their pattern + tests |
| I7 | Non-members get 404, not 403 | IDOR guard: membership miss → `notebook_not_found` |
| I8 | Migrations are forward-only | no `drop_column`/`drop_table` of something still read by the previous release |

## Output format
```
| Invariant | Status | Evidence |
|---|---|---|
| I1 | holds | services/retrieval.py:34 filters notebook_id |
...
Verdict: ok | fail — <one-line reason>
```
