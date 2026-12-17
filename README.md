# ZanNote — answers from Kazakhstan law where every sentence links to the article

ZanNote is a source-grounded AI research notebook (Track B #20, NotebookLM / Perplexity class)
built for Kazakhstan. Its core job: **check your contract against the law, clause by clause**.
Put the Labour/Tax/Civil Code from adilet.zan.kz and your contract into a notebook, press
«Проверить договор», and every clause gets a verdict — contradicts the law / compliant / no norm
in the notebook — with the violating words underlined and the exact article highlighted. You can
also ask questions in Russian or Kazakh over the same notebook; every answer sentence cites the
article and paragraph, and if your sources don't contain the answer, ZanNote says so instead of
guessing. (General legal questions are already answered for free by the state chat bot on
adilet.zan.kz — ZanNote is for *your* documents; see `docs/product/competitive-teardown.md`.)

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/240103175-rgb/zannote?quickstart=1)

**Try it in the browser:** the button starts the full stack in a GitHub Codespace (test mode:
dev login, fake LLM and payments, no keys needed). First start takes ~5 minutes; the site opens
on port 3000. For live Gemini answers, add a Codespaces secret `ZN_GEMINI_API_KEY`
(GitHub → Settings → Codespaces → Secrets, grant this repository) before starting.

| | |
|---|---|
| Production | https://zannote.kz · API https://api.zannote.kz |
| Dev (mobile-deployed) | https://dev.zannote.kz |
| Observability | https://obs.zannote.kz (protected) |

## University submission (17.12.2026)
- Requirement-by-requirement status and a conservative score (not the official grade): [`docs/qa/FINAL_COMPLIANCE_REPORT.md`](docs/qa/FINAL_COMPLIANCE_REPORT.md); full evidence in [`docs/qa/UNIVERSITY_REQUIREMENTS_AUDIT.md`](docs/qa/UNIVERSITY_REQUIREMENTS_AUDIT.md).
- Defense deck: [`presentation/final_presentation.pdf`](presentation/final_presentation.pdf); part summaries: `presentation/product-info.md`, `dev-info.md`, `infra-info.md`.

## Architecture
```mermaid
flowchart LR
  U[Browser] --> ING[ingress-nginx + ModSecurity, TLS, rate limits]
  TG[Telegram] --> ING
  ING --> WEB[Next.js web] --> API[FastAPI api]
  ING --> API
  API --> PG[(PostgreSQL 16 + pgvector via Odyssey pooler)]
  API --> R[(Valkey: cache, rate limits, queue)]
  W[arq worker: ingestion] --> R
  W --> PG
  API & W --> GEM[Gemini]
  API --> POLAR[Polar] & GOOG[Google OAuth]
  API & WEB & W --> OTEL[OTel collector] --> LGTM[Tempo · Loki · Prometheus · Grafana]
  LGTM --> AM[Alertmanager] --> ONC[AI on-call responder] --> TG
```
Hosted on **Yandex Cloud kz1** (Managed Kubernetes): `.kz` domains must resolve to IPs announced
in Kazakhstan (ADR-0003). Details: `docs/specs/ARCHITECTURE.md`, `infra/`.

## AI-native delivery
Spec (`docs/specs`) → harness (`AGENTS.md`, ADRs, skills) → orchestrator graph
(`agents/orchestrator`: intake → PM → eng review → [TDD repro] → dev ⇄ QA/red-team → deploy dev →
human approval → prod) → evidence-rich PRs → Argo CD canary. Voice or text from the phone starts the
same graph (`agents/telegram_devbot`). See `docs/agents/`.

## Quickstart
```bash
cp .env.example .env          # fake LLM/payments by default: runs fully offline
make dev                      # postgres+pgvector, redis, api, worker, web, OTel LGTM
open http://localhost:3000    # sign up on /register (or "Тестовый вход" on /login)
make lint test contract e2e   # the same gates CI runs
```
No Docker on macOS? `./scripts/dev-local.sh` installs Postgres+pgvector, Redis, uv and Node via
Homebrew and starts api + worker + web on the same ports.

### What works end to end (test mode, no keys needed)
| Flow | Where |
|---|---|
| Sign up / sign in with email + password (scrypt hash), Google when `ZN_GOOGLE_CLIENT_ID` is set | `/register`, `/login` |
| Profile, change/set password (signs out other sessions), «sign out everywhere», delete account | `/app/account` |
| Notebooks: create, rename, delete, leave; sources: add (adilet / PDF / DOCX / text), delete | `/app`, `/app/n/<id>` |
| Cited answers, public answer links, clause-by-clause contract review | `/app/n/<id>` |
| Invite links with viewer/editor roles, member list, revoke link, remove member | «Поделиться» in a notebook |
| Plans and limits: usage meters, upgrade, checkout (test card `4242 4242 4242 4242`), payment history, cancel at period end, resume | `/pricing`, `/billing/checkout`, `/app/account#billing` |
| Telegram account linking (deep link) | `/app/account#telegram` |

With `ZN_POLAR_MODE=sandbox|production` the same buttons go to Polar's hosted checkout and
subscription state arrives by webhook; cancel/resume call Polar's API.
Agents: `cd agents && uv sync && uv run python -m orchestrator.cli graph`.

## Repository map
| Path | What |
|---|---|
| `apps/api` | FastAPI, SQLAlchemy, Alembic, arq worker, evals |
| `apps/web` | Next.js app + Playwright E2E |
| `agents/` | orchestrator, phone dev bot, AI on-call responder |
| `.claude/skills` | custom skills; `skills.lock.yaml` pins the GitHub skills |
| `infra/` | Terraform (Yandex kz1), Helm, platform, observability, Argo CD |
| `load-testing/` | hybrid k6 protocol + browser suite, 7 tiers |
| `docs/` | product evidence, specs, ADRs, agents, infra, load-testing |
| `presentation/` | defense deck and infographics |

## How work gets in
Every change starts from a labeled GitHub issue (`scripts/issues.yaml`, `scripts/ship.py`), lands
through a PR with `Closes #n`, and passes CI (lint, strict typing, tests, contract drift, evals,
gitleaks, semgrep, trivy, issue policy). Team roles and schedule: `docs/TEAM_PLAN.md`.

ZanNote is a reference tool. Its answers are not legal advice.
