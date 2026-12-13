# gstack `/plan-eng-review` — ZanNote contract review path

| | |
|---|---|
| Skill | `garrytan/gstack` `plan-eng-review` @ `87de8cc`: scope challenge → architecture → code quality → tests (regression rule) |
| Run | 13.12.2026, Claude Code (agent session) |
| Target | The 10-star path: `POST /reviews` → `services/review.py` → arq `review` job → `GET /reviews/{id}` polling → `ReviewPanel`; plus `docs/specs/ARCHITECTURE.md` |

## Scope challenge
Reviewed one path end to end (the demo path) instead of the whole repo: it carries the money
(quota), an external API (Gemini) and a background worker, so it has the most failure modes.

## What already exists (verified, not re-built)
- Citation gate on every judgement (`validate_judgement` → `validate_citations`), paraphrased quotes dropped.
- Per-clause LLM failures degrade to `unchecked`, never to "compliant" (`test_llm_outage_marks_clauses_unchecked_not_ok`).
- Idempotent retry: `_prepare` deletes partial findings before re-running.
- arq job id `review:<id>` deduplicates enqueue; rate limit on start (`rate_limit_per_minute // 6`).
- Clause cap 60 with a visible "документ длинный" notice.

## Findings
| ID | Severity | Failure mode | Evidence | Fix |
|---|---|---|---|---|
| **E1** | high (money, trust) | Quota is consumed in `start_review` *before* the job runs. If the job fails (Gemini 503 on embeddings, circuit open, no clauses), the user gets nothing and still loses 1 of 3 free reviews | `quota.consume_review` had no inverse; new test `test_failed_review_gives_the_quota_unit_back` was **red** (`assert 1 == 0`) | `quota.refund_review`; `run_review` refunds on any failure path |
| **E2** | high (UX, ops) | A worker killed mid-review (OOM, node drain, arq `job_timeout` cancellation) never reaches the `except` in `run_review`: status stays `running`, the UI polls forever | No stale-review handling anywhere; new test `test_review_stuck_after_worker_death_is_failed_and_refunded` was **red** (`'running' == 'failed'`) | `expire_if_stale`: a queued/running review older than `review_stale_after_s` = job_timeout × max_tries + margin (2700 s) is marked `failed/timed_out` and refunded on read (get + list); UI explains it |
| E3 | low | `zn_reviews_total` had no label for timeouts, so E2 would be invisible on the RED dashboard | — | Counter now increments `status="timed_out"` |
| E4 | info | `AGENTS.md` (= `CLAUDE.md`, the agents' context) still mentions "Hetzner + Cloudflare + k3s" in the folder table while ADR-0003 moved to Yandex kz1 | `AGENTS.md` layout table | Doc fix in this PR |

## Test review (regression rule)
Both bugs got a failing integration test first (real Postgres + pgvector), then the fix:
`apps/api/tests/integration/test_reviews.py` — API suite 90 → 92 tests, `mypy --strict`, ruff,
contract drift all green.

## What we cut or changed
- Shipped E1–E3 (branch `fix/review-refund-and-stale`, CHANGELOG "Fixed").
- E4 corrected in `AGENTS.md`.
- Not changed: moving quota consumption to job completion (would let a user start unlimited parallel reviews past the limit); refund-on-failure keeps the atomic check at start.
