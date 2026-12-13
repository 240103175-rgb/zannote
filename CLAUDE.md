# AGENTS.md — ZanNote repository harness

This file is the single context-engineering entry point for every coding agent
(Claude Code, Codex, OpenCode) and every human working in this repo.
`CLAUDE.md` is a symlink to this file.

## Product in one line
ZanNote is a source-grounded AI research notebook for Kazakhstan law: users put
laws from adilet.zan.kz, contracts and PDFs into a notebook, ask questions in
Kazakh or Russian, and every answer cites the exact article/paragraph it came from.

## Golden rules (non-negotiable)
1. **No GitHub Issue → no change.** Every branch is `<type>/<issue>-<slug>`,
   every PR body contains `Closes #<issue>`, every commit message ends with `Refs #<issue>`.
2. **Never push to `main`.** Work in a branch or git worktree. `main` is protected.
3. **`docs/specs/openapi.yaml` is the API source of truth.** Change the spec first,
   then run `make contract` to regenerate the frontend client. CI fails on drift.
4. **No secrets in git.** Only `.env.example`. Gitleaks runs in pre-commit and CI.
5. **Every answer must be grounded.** The RAG pipeline must never return an
   answer sentence without at least one citation to a stored chunk. If retrieval
   is empty, the API returns `insufficient_context`, it does not guess.
6. **External APIs go through `app/integrations/*` only**, which wrap the
   resilience layer (timeout + retry with jitter + circuit breaker). Never call
   `httpx` directly from routes or services.
7. **Logs never contain PII or document text.** Log ids, counts, timings, `trace_id`.

## Layout (folder boundaries)
| Path | Owner role | What lives there | May import from |
|---|---|---|---|
| `apps/api/app/api` | Full-stack | FastAPI routers (thin) | `services`, `schemas` |
| `apps/api/app/services` | Full-stack | business logic (RAG, notebooks, billing) | `repositories`, `integrations` |
| `apps/api/app/integrations` | Full-stack | Gemini, Google OAuth, Polar, Telegram, adilet | `core.resilience` |
| `apps/api/app/workers` | Full-stack | arq background jobs (ingestion, embeddings) | `services` |
| `apps/web` | Full-stack | Next.js 15 app; API types are generated, never hand-written | `src/lib/api` |
| `agents/orchestrator` | AI/Agent | state-graph runner for autonomous feature delivery | — |
| `agents/telegram_devbot` | AI/Agent | phone voice/text → orchestrator | `orchestrator` |
| `agents/oncall` | AI/Agent | read-only AI on-call responder | — |
| `.claude/skills` | AI/Agent | our custom skills | — |
| `infra/terraform` | Platform/SRE | Yandex Cloud kz1 IaC: VPC, Managed Kubernetes, PostgreSQL, Valkey, registry, DNS, OIDC (ADR-0003) | — |
| `infra/helm` | Platform/SRE | Helm chart, values-dev / values-prod | — |
| `infra/observability` | Platform/SRE | OTel collector, dashboards, alert rules | — |
| `load-testing` | Platform/SRE | k6 protocol + k6/browser user simulation | — |
| `docs/product` | Product | validation evidence | — |

## Exact commands
```bash
make setup          # install api (uv) + web (npm) deps, pre-commit hooks
make dev            # docker compose up: postgres+pgvector, redis, api, worker, web, otel-lgtm
make lint           # ruff + mypy --strict (api) ; eslint + tsc --noEmit (web)
make test           # pytest unit + integration (api) ; vitest (web)
make contract       # regenerate web client from openapi.yaml + check API matches spec
make e2e            # playwright against docker compose stack
make evals          # golden-set RAG evals (citation grounding, accuracy, latency)
make security       # gitleaks + semgrep + trivy fs
```
A task is **done** only when `make lint test contract` is green and, for UI
changes, `make e2e` is green.

## Coding conventions
- Python 3.12, FastAPI, SQLAlchemy 2.0 async, Pydantic v2, `ruff` + `mypy --strict`.
- TypeScript strict, Next.js App Router, React Server Components by default.
- Max cyclomatic complexity 10 (ruff `C901`). No function over 60 lines.
- Tests: `tests/unit` (no IO), `tests/integration` (real Postgres via testcontainers
  or docker compose), `tests/contract` (schemathesis against openapi.yaml).
- DB migrations: Alembic, **forward-only**, expand → migrate → contract. No
  destructive change in the same release that stops using a column.

## Loop budget for agents
- Max 4 Dev↔QA iterations per task, max 400k tokens, max $3.00 per run.
- On budget exhaustion: stop, write a summary in the issue, label `needs-human`.
- Bugs: write a failing test first, show it fails, then fix (TDD regression loop).

## Architecture decisions
See `docs/adr/`. Read the ADRs before changing a boundary listed above.
