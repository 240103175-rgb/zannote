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
| Phone → dev | Telegram voice/text → `phone-triggered` issue → PR → dev.zannote.kz | **Not run yet.** Code and unit tests exist (`agents/telegram_devbot`, `agents/tests`); no real phone-triggered run, so no run id is shown. It needs the owner: a Claude Code login in a Codespace (`bash scripts/devbot.sh`) and the `@zannote_dev_bot` token; DEV deploy itself was verified live on 17.12 (steps: `docs/qa/UNIVERSITY_REQUIREMENTS_AUDIT.md` §7b) |
| Prod alert → phone + AI diagnosis | Alertmanager → on-call responder → Telegram | Unit-tested. On 17.12 the live responder was found down for ~4 days (placeholder image, missing secret) and repaired (#446); it now accepts Alertmanager webhooks. **No page has reached a phone:** the Telegram token is still a placeholder (owner step, audit §7a). DEV pod drills ran: recovery in 11.6 s (api) and 3.4 s (worker) |
| FinOps | `agents/orchestrator/finops.py`, budget $3/run | $/shipped feature: not measured (no orchestrator run yet) |
| Skills | `.claude/skills.lock.yaml`, `docs/agents/SKILLS_INVENTORY.md` | 19 external entries installed at pinned SHAs (verified 17.12); 16 with usage evidence (#426, #432, #436, #451, #453; the differential-review found a real billing bug, fixed test-first in #430); 3 custom skills in CI |
| Traceability | issues + `issue-policy.yml` | ~200 labelled issues, 196 merged PRs with `Closes #n`; 3 early commits without an issue (left as is, no history rewrite) |

## Phone-triggered run
Not performed yet. When the owner runs it, paste the phone screenshots and the
`orchestrator.cli show <run>` excerpt here. Nothing is shown until a real run exists.
