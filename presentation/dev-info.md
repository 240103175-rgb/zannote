# Development — AI-native pipeline (max 3 pages)

![diagram](diagrams/2-ai-pipeline.png)

## Pipeline
`PRD / OpenAPI / ADRs` → `AGENTS.md` harness → skills (19 pinned GitHub skills + 3 custom) →
**orchestrator graph** (intake → PM → eng review → [TDD repro] → dev ⇄ QA + red-team, budget
4 iterations / 400k tokens / $3 → deploy dev → human approval → prod canary) → PR with evidence.

## Proof
| Requirement | Where | Evidence |
|---|---|---|
| OpenAPI 3.1 as single source of truth, drift gate | `docs/specs/openapi.yaml`, `make contract CHECK=1` | CI job `api`, `web` |
| Tests | api 243 (unit + integration on real Postgres/pgvector), web 112 unit (vitest), agents 28, Playwright E2E 77 (desktop + phone) | counted 17.12, all green; CI `ci` 82 successful runs |
| RAG evals (deterministic) | `apps/api/evals` | grounding 1.00, citation accuracy 0.917, 0 hallucinated articles (offline baseline) |
| Custom skills | `.claude/skills/zannote-*` | red-team caught «статью N» bypass; drift auditor caught 2 untested endpoints |
| gstack reviews | `docs/product/*-review.md`, `office-hours.md` | eng review: quota burned on failed reviews + reviews stuck forever; design review: citation tap dead on phones → 3 failing-first tests → fixed |
| 3+ external APIs with resilience | Gemini, Google OAuth, Polar, Telegram (+ adilet fetch) | timeouts, retries with jitter, breakers, signed and idempotent webhooks, offline fakes in CI |
| Phone → dev | Telegram voice/text → `phone-triggered` issue → PR → dev.zannote.kz | **First live runs 17.12, 23:29 and 23:31** (`05610acd46a2`, `dc1f007dc7cf`): the necessity validator answered the phone and rejected two requests before any dev tokens were spent. The third, a bug that keeps users from signing in (run `da5a14db59e9`), was **accepted and created the labelled issue #475**. As of 23:35 **no phone run has reached a PR or the DEV deploy.** Details below |
| Prod alert → phone + AI diagnosis | Alertmanager → on-call responder → Telegram | Unit-tested. On 17.12 the live responder was found down for ~4 days (placeholder image, missing secret) and repaired (#446); it now accepts Alertmanager webhooks. **No page has reached a phone:** the Telegram token is still a placeholder (owner step, audit §7a). DEV pod drills ran: recovery in 11.6 s (api) and 3.4 s (worker) |
| FinOps | `agents/orchestrator/finops.py`, budget $3/run | $/shipped feature: not measured (no feature has been shipped by an orchestrator run yet) |
| Skills | `.claude/skills.lock.yaml`, `docs/agents/SKILLS_INVENTORY.md` | 19 external entries installed at pinned SHAs (verified 17.12); 16 with usage evidence (#426, #432, #436, #451, #453; the differential-review found a real billing bug, fixed test-first in #430); 3 custom skills in CI |
| Traceability | issues + `issue-policy.yml` | ~200 labelled issues, 196 merged PRs with `Closes #n`; 3 early commits without an issue (left as is, no history rewrite) |

## Phone-triggered run
Bot `@zannote_dev_bot`, started in a GitHub Codespace with `scripts/devbot.sh`, 17.12.2026 (UTC+5).

| Time | What happened |
|---|---|
| 23:23 | Task sent from Telegram. No reply: the SQLite run store was opened in another thread (#471, fixed with a failing-first test in #472) |
| 23:29 | Same task, run `05610acd46a2`. The **necessity validator rejected it**: PRD v0.5 §4 freezes new features until 5 CusDev interviews are logged, and the log is empty |
| 23:31 | Bug report «the bot ignores /start», run `dc1f007dc7cf`. **Rejected** as internal tooling outside the product scope; the reply names the root cause in `bot.py` |
| 23:33 | Bug report «Забыли пароль? does nothing without a mail app», run `da5a14db59e9`. **Accepted**: the bot created issue #475 and started the spec |

<img src="evidence/phone-run-05610acd46a2.png" alt="Telegram chat with the rejected request" width="420">
<img src="evidence/phone-run-dc1f007dc7cf.png" alt="Telegram chat with the second rejected request" width="420">
<img src="evidence/phone-run-da5a14db59e9.png" alt="Telegram reply: accepted, issue #475" width="420">

Written at 23:35, while the third run was at the spec stage. Its later stages are in issue #475, if it reached them.
