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
| Tests | api 92 (unit + integration on real Postgres/pgvector), web 31 unit, agents 13, Playwright E2E 10 (desktop + Pixel 7) | CI runs; counted 13.12 |
| RAG evals (deterministic) | `apps/api/evals` | grounding 1.00, citation accuracy 0.917, 0 hallucinated articles (offline baseline) |
| Custom skills | `.claude/skills/zannote-*` | red-team caught «статью N» bypass; drift auditor caught 2 untested endpoints |
| gstack reviews | `docs/product/*-review.md`, `office-hours.md` | eng review: quota burned on failed reviews + reviews stuck forever; design review: citation tap dead on phones → 3 failing-first tests → fixed |
| 3+ external APIs with resilience | Gemini, Google OAuth, Polar, Telegram (+ adilet fetch) | timeouts, retries with jitter, breakers, signed and idempotent webhooks, offline fakes in CI |
| Phone → dev | Telegram voice/text → `phone-triggered` issue → PR → dev.zannote.kz | run id: __, issue #__, PR #__, screenshots below |
| Prod alert → phone + AI diagnosis | Alertmanager → on-call responder → Telegram | game-day screenshots |
| FinOps | `docs/agents/FINOPS.md` | $/shipped feature: __ |

## Phone-triggered run (paste screenshots + `orchestrator.cli show <run>` excerpt)
