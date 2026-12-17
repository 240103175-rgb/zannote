# University requirements compliance audit (17.12.2026)

Issue: #423. Snapshot of `main` at `91a3946` (199 commits), plus PRs #418/#419 that were merging
while this was written.

**How to read this.**
- The original course requirements document is not in the repo. Rows follow the 12 audit areas
  the team was given and the numbering in `docs/DEFENSE_CHECKLIST.ru.md`.
- A file in the repo is not proof that something works. A row is "verified" only when there is a
  run, a test or a live check, and it is linked.

**Statuses** (only these five):

| Status | Meaning |
|---|---|
| ✅ **Verified** | Implemented and verified |
| 🟡 **Not verified** | Implemented but not verified |
| ◐ **Partial** | Partially implemented |
| ❌ **Missing** | Not implemented |
| 👥 **Human** | Requires human participation |

**Weights:** Product 30 %, Development 40 %, Infrastructure 30 %.

Checks re-run for this audit, today:

| Check | Result |
|---|---|
| API test suite (`apps/api`, pytest) | 243 passed |
| Agents test suite (`agents/`, pytest) | 28 passed |
| Web unit tests (vitest) | 112 passed |
| Browser E2E (Playwright, local prod build) | 77 passed |
| `make contract` | OpenAPI → TS client regenerated with no drift |
| `gitleaks git` (full history, 405 commits on all refs) | no leaks found |
| `gitleaks dir` (working tree) | 7 hits, all in the git-ignored `apps/web/.next/` build cache (random Next.js preview keys from a local build); nothing tracked |
| `scripts/install-skills.sh` | all 19 pinned external skill entries installed at their pinned SHAs (16 vendor folders: gstack holds 6 skills) |

---

## 1. Summary by weight

| Area (weight) | Sections | ✅ | 🟡 | ◐ | ❌ | 👥 | Biggest gaps |
|---|---|---|---|---|---|---|---|
| Product validation (30 %) | §2 | 2 | 1 | 8 | 0 | 2 | No interviews, no external users, no LOIs, no paid conversions; the gstack reviews ran after V1 |
| AI-native development (40 %) | §3, §4 | 15 | 4 | 3 | 0 | 1 | Phone→dev pipeline never run end-to-end; 11 of 19 external skills have no usage evidence |
| Infrastructure (30 %) | §5, §6 | 10 | 2 | 5 | 0 | 3 | Load 10K–100K not run (capacity); no game day, postmortem or backup drill; Terraform plan preview in CI skipped |

---

## 2. Product validation (30 %)

| # | Requirement | Status | Evidence (files, issues, PRs, runs) | Remaining work | Human? |
|---|---|---|---|---|---|
| P1 | Four gstack reviews before code (office hours, CEO, design, eng) | ◐ | `docs/product/office-hours.md`, `ceo-review.md`, `design-review.md`, `eng-review.md`. Each changed code: D1 mobile citation fix plus `e2e/mobile-review.spec.ts`; E1/E2 quota-refund and stale-review fixes with failing-first tests. **They ran on 13.12, after V1 was built, not before code** (each file says so) | Say it openly at the defense | no |
| P2 | Competitive teardown | 🟡 | `docs/product/competitive-teardown.md` (47 lines, filled). The claims about competitors were not re-checked today | Re-check competitor prices and features before the defense | yes (light) |
| P3 | Kill / pivot criteria | ◐ | `docs/product/cusdev-synthesis.md` H1–H4 thresholds (e.g. "0 LOIs after 30 contacts"). The result columns are empty | Fill them after interviews | yes |
| P4 | Walking skeleton → live product | ✅ | Live on https://zannote.kz: 86 successful `deploy-prod` runs; `prod-smoke` 15/15 success; prod check 13/13 PASS (`docs/qa/FINAL_AUDIT_2026-12-17.md` §9) | — | no |
| P5 | Customer interviews (≥ 15) | 👥 | `docs/product/cusdev-script.md` exists. `cusdev-log.md` has **15 empty rows: 0 interviews recorded** | Hold and record real interviews | **yes** |
| P6 | Funnel and analytics | ◐ | Funnel instrumentation and UTM tags in code. `outreach.md` metrics (sent, replied, signups) are empty | Real outreach and the numbers it produces | **yes** |
| P7 | External users / traction | 👥 | None recorded. The repo has no evidence of users outside the team | Invite real users; record counts from the admin stats page | **yes** |
| P8 | Growth loop | ◐ | Public answer pages `/a/<slug>` with a CTA tagged `utm_source=public_answer` (`unit-economics.md`, growth-loop section) | No measured loop conversion | yes |
| P9 | Pricing experiments | ◐ | Plans and Polar checkout are built. The owner tested the **sandbox** checkout (no real charge). No price test has data | Run a fake-door or price test with real visitors | **yes** |
| P10 | Feedback → ship cycles | ◐ | Owner feedback → fix in under 1 h, three times on 17.12 (#405→PR #408 in 19 min, #404→PR #406, #414→PR #418; `presentation/product-info.md`). Review → fix cycles (design/eng). 0 issues labelled `iteration` from external user feedback | Record ≥ 2 user-feedback → PR cycles | **yes** |
| P11 | ≥ 3 AI-era validation methods with evidence | ◐ | With evidence: (1) **gstack AI reviews** that changed scope and code (P1); (2) **LLM-graded legal benchmark** — `docs/qa/legal-bench/` (offline grading of 56 clauses), expert-review sheet `EXPERT_REVIEW.csv` (#417), expert scores not yet filled; (3) **pain-mining scripts** `docs/product/pain-mining/collect.py`, `tag.py`, but no committed output. Templates only, no data: `anti-wrapper.md`, `benchmark-vs-adilet.md`, `concierge-pilot.md` | Run `benchmark-vs-adilet.md` by hand (free, about 1 h) and get one lawyer to fill `EXPERT_REVIEW.csv` | **yes** |
| P12 | Unit economics | ◐ | `docs/product/unit-economics.md` (generated by `unit_economics.py`). LLM cost per question is **$0.00196**, computed from list prices and token counts. Plan mix, usage and FX are **labelled assumptions**. The infra cost cells are empty, so gross margin and CAC payback are not computed | Fill infra ₸/month from the Yandex billing console (owner access), then rerun the script | **yes** (billing access) |
| P13 | Positioning: an independent workspace, not an adilet wrapper | ✅ | PR #418 (#414): landing, meta and manifest texts; footer says "not affiliated with adilet.zan.kz"; vitest and e2e checks; checked on prod after deploy (§10) | — | no |

**What the owner must do (product, about 1 day of work)** — no AI can do this part:

1. Interview at least 5 (target 15) lawyers, accountants or SME owners with `cusdev-script.md`. Write each one into `cusdev-log.md`: date, role, quotes, pain score.
2. Send the outreach in `outreach.md` and copy the real sent / replied / signup numbers.
3. Ask at least 3 people outside the team to use the product. Read the user count from `/app/admin`.
4. Ask one lawyer to fill `docs/qa/legal-bench/EXPERT_REVIEW.csv`.
5. Run the 10 questions in `benchmark-vs-adilet.md` on adilet.zan.kz and on ZanNote, and fill the table.
6. Paste the monthly cost from the Yandex billing console into `finops.md`, then rerun `unit_economics.py`.

---

## 3. AI-native development (40 %)

| # | Requirement | Status | Evidence | Remaining work | Human? |
|---|---|---|---|---|---|
| D1 | Spec-driven development | ✅ | `docs/specs/` (PRD and the OpenAPI spec); specs under `docs/specs/` referenced by PRs | — | no |
| D2 | OpenAPI 3.1 generated from code | ✅ | `docs/specs/openapi.yaml`, `apps/api/scripts/openapi.py`; ADR-0006 | — | no |
| D3 | Generated typed client | ✅ | `apps/web/src/lib/api/schema.d.ts` (openapi-typescript), `client.ts` (openapi-fetch) | — | no |
| D4 | Drift gates in CI | ✅ | `make contract` (CHECK=1 in CI `contract` job); `zannote-contract-drift` skill D1–D5; re-run today with no drift | — | no |
| D5 | AGENTS.md / CLAUDE.md | ✅ | `AGENTS.md`, `CLAUDE.md` at the repo root | — | no |
| D6 | ADRs | ✅ | `docs/adr/0001`–`0007` | — | no |
| D7 | Automated verification loops | ✅ | CI on every PR: ruff, mypy, vulture, pytest, invariants, contract, tsc, eslint, vitest, Playwright, gitleaks, Trivy (82 successful `ci` runs). Required before merge | — | no |
| D8 | GitHub Issue traceability | ◐ | About 200 issues, 0 without labels, 196 merged PRs with `Closes #n`, plus the `issue-policy.yml` check. **3 commits on `main` have no issue:** `2421dc5 Initial commit`, `e4dc30b chore: initialize repository` (11.12) and `cf37014 Add files via upload` (16.12, a GitHub web upload). They are left as they are: history is not rewritten and no issue is back-dated | Mention them openly at the defense | no |
| D9 | External skills: ≥ 10 installed **and** used | ◐ | **Installed:** all 19 entries (pinned SHAs in `.claude/skills.lock.yaml`), verified today by `install-skills.sh`. **Used, with evidence:** 8 — office-hours, plan-ceo-review, plan-design-review, plan-eng-review, webapp-testing, frontend-design (`docs/agents/SKILLS_INVENTORY.md`), plus supply-chain-risk-auditor and terraform-style-guide (17.12, PR #426, `docs/qa/skills-evidence/`: 15 missing Terraform descriptions fixed; advisory coverage limited by network, stated). The other 11 have no usage evidence, and none is claimed | Use 2+ more on real tasks and link the PR each produced | partly |
| D10 | Custom skills (3) | ✅ | `.claude/skills/zannote-invariants`, `zannote-contract-drift`, `zannote-redteam`. Invariants run in CI and locally; drift runs in CI | — | no |
| D11 | Orchestrator: persisted state, conditional transitions | ✅ | `agents/orchestrator/` (`store.py` SQLite run/event tables, `graph.py` `next_node()`); ADR-0004; `agents/tests/test_orchestrator.py` covers every edge and resume after restart — **28 tests pass today** | — | no |
| D12 | Orchestrator: retry, token and cost budgets | ✅ (unit level) | `graph.Budget`: 4 Dev↔QA iterations, 400k tokens, $3 per run. Escalation tested in `test_orchestrator.py` | Never exercised by a real run | no |
| D13 | Worktrees, QA loop, human approval gate, evidence PR | 🟡 | `tools.Git.worktree()`, the `qa` node, `await_approval` and `nodes._pr_body()` exist and are unit-tested. **No real run produced a PR** | One real run (D14) | yes |
| D14 | **Phone-to-Dev pipeline** (Telegram → validation → spec → review → code → QA → PR → DEV deploy → Telegram reply with URL, issue, PR, tests, tokens, cost, run id) | 👥 | Code: `agents/telegram_devbot/bot.py`, `docs/agents/TELEGRAM_BOT.ru.md`. The `phone-triggered` label is used only on issue #8, which is the task to *build* the bot. **No real phone-triggered run exists**, so `presentation/dev-info.md` has no run id and none is invented. Blocked by: a Telegram bot token, an agent CLI login on a host that runs the bot, an LLM budget (the Gemini budget is spent), and `deploy-dev` being reachable | The owner runs the bot once from a laptop (steps in §7) and commits the trace and screenshots | **yes** |
| D15 | Auto DEV deploy | 🟡 | `deploy-dev.yml` (`workflow_dispatch`, called by the orchestrator): 1 success (run 49493373480, 15.12), 3 earlier failures. dev.zannote.kz is not reachable from this audit environment (network allowlist), so it was not checked today | Owner opens https://dev.zannote.kz | yes |
| D16 | LLM evals / red team | ✅ | `retrieval-eval` workflow (8 successful runs); `docs/agents/EVALS.md`, `REDTEAM_LOG.md`; legal benchmark `docs/qa/legal-bench/` | — | no |

---

## 4. External APIs

| # | Requirement | Status | Evidence | Remaining work | Human? |
|---|---|---|---|---|---|
| A1 | Gemini | ✅ (earlier) | Real cited answers verified on prod earlier, and the `studio-smoke` run on 17.12 used real Gemini. **The budget is now spent: no Gemini calls were made for this audit** | — | — |
| A2 | Polar payments | ◐ | `app/integrations/polar.py`; `tests/integration/test_billing_lifecycle.py` (full subscription cycle with a mocked Polar). The **owner tested the sandbox checkout by hand**. That scope is sandbox only: no real charge was made, and none will be made | — | — |
| A3 | Google OAuth | 🟡 | `app/integrations/google_oauth.py`, covered by tests. Owner login on prod works (admin access was verified earlier) | — | no |
| A4 | Telegram (alerts / bot) | 🟡 | `app/integrations/telegram.py`, `routes/telegram.py`; Alertmanager `telegram-direct` receiver | A real alert reaching a phone was never recorded (I4) | yes |
| A5 | Timeouts, backoff + full jitter, circuit breakers | ✅ | `app/core/resilience.py` (`RetryPolicy`, `CircuitBreaker`, full jitter); used in `polar.py`, `telegram.py`, `gemini.py`, `fetcher.py`; tests in `tests/unit/test_fetcher_resilience.py` | — | no |
| A6 | Signed webhooks and idempotency | ✅ | `routes/billing.py`: signature check (bad signature → 401) and an idempotency row per event; tested in `test_billing_lifecycle.py` | — | no |
| A7 | Mocks and contract tests | ✅ | `tests/unit/test_integration_contracts.py` (17 tests), `fake_judge.py`, `ZN_LLM_MODE=fake` | — | no |

---

## 5. Infrastructure (30 %)

| # | Requirement | Status | Evidence | Remaining work | Human? |
|---|---|---|---|---|---|
| I1 | .kz domain and subdomains | ✅ | zannote.kz and api.zannote.kz live (prod check today). dev.zannote.kz and obs.zannote.kz were issued certificates on 15.12, but cannot be reached from this environment | — | no |
| I2 | HTTPS, HSTS, cert renewal, SSL Labs | ✅ | **A+** on both hosts, `tls-grade` run 49497690589; `docs/infra/tls-proof.md` plus a screenshot; HSTS 2 years with preload; cert-manager + Let's Encrypt | — | no |
| I3 | NGINX ingress: rate limits, headers, body limits | ✅ | `infra/platform/ingress-nginx.values.yaml` (HSTS, `proxy-body-size 1m`, status 429), `templates/ingress.yaml` (`limit-rps`). Live headers checked in the prod audit | — | no |
| I4 | Managed Kubernetes and registry | ✅ | Yandex Managed K8s kz1 plus Container Registry (`infra/terraform/kubernetes.tf`); 86 successful prod deploys | — | no |
| I5 | Hardened Dockerfiles and Trivy | ✅ | Trivy fs and image scans in `ci.yml` (fail on CRITICAL/HIGH); non-root images | — | no |
| I6 | Probes, limits, HPA, PDB | ✅ | `templates/api.yaml`, `worker-web.yaml`, `scaling.yaml`. The HPA was seen scaling the api 1 → 3 in the 1K test | — | no |
| I7 | DEV / PROD separation | ◐ | Separate namespaces, Argo CD apps and Lockbox secrets. **Same node**: dev shares the only apps node with prod (grant footprint). No staging exists; it is only proposed | Separate node group (paid) | budget |
| I8 | Terraform, remote state, plan previews | ◐ | `infra/terraform/` with an S3 backend (`zannote-tfstate`, native lockfile) declared in `versions.tf`. Applies were run by the owner from a laptop. The `infra` workflow's plan job is **skipped** (24 skipped, 2 failed) because the CI service account for Terraform is not configured, so no PR shows a plan preview | Configure the CI service account (owner decision) | yes |
| I9 | OIDC and secrets | ✅ | GitHub OIDC → Yandex IAM in deploy workflows and `infra/billing/apply-budget.sh`; External Secrets + Lockbox (`infra/platform/external-secrets.yaml`); no secrets in git (gitleaks today) | — | no |
| I10 | Managed PostgreSQL, Odyssey pooler, Valkey | ✅ | Terraform resources; the pooler bounded connections at the 5K test (17 → 90) | — | no |
| I11 | Queues and safe migrations | ✅ | arq worker; Alembic forward-only migrations as a Helm pre-upgrade job (`migrate-job.yaml`) | — | no |
| I12 | CI/CD and rollback | ✅ | Argo CD + Argo Rollouts canary; 86 successful prod deploys; a failed deploy (numeric tag, 17.12) left prod on the previous version and was fixed in #412 | — | no |
| I13 | FinOps and budget alert | ◐ | `infra/billing/budget.json` (38 400 ₸ at 50/80/100 %) applied as code. `finops.md` cost tables are **empty** | Fill from the billing console | yes |
| I14 | Load 1K → 100K | ◐ | **Real runs:** smoke, **1K** (16 RPS, read p95 316 ms, 0 % errors) and **5K** (51.7 RPS, read p95 7.5 s, 0.39 % errors) on the cluster — `docs/load-testing/REPORT.md`, `load-test` run 49498622357. **10K, 25K, 50K, 75K and 100K were not run.** Bottleneck at 5K: one 2-vCPU apps node shared by prod and dev, and the autoscaler's scale-up failed ("in backoff after failed scale-up"); Postgres was not the limit. Running 10K+ would only degrade prod | Raise `apps_nodes` and the compute quota (costs money and needs authorization), then rerun 5K → 10K | **budget** |

---

## 6. Observability, on-call, recovery

| # | Requirement | Status | Evidence | Remaining work | Human? |
|---|---|---|---|---|---|
| O1 | OTel traces, metrics, logs, correlation | 🟡 | `app/core/telemetry.py`; `infra/observability/` (otel-collector, Tempo, Loki, Promtail, kube-prometheus-stack) | Screenshots from Grafana (obs.zannote.kz is not reachable from here) | yes |
| O2 | RED/USE dashboards, Grafana protected | 🟡 | `infra/observability/dashboards/`; anonymous access off, login form on (`kube-prometheus-stack.values.yaml`) | Screenshots | yes |
| O3 | Phone alert within 2 min, read-only AI diagnosis | ◐ | `alerts.yaml`; Alertmanager → `oncall-ai` (`agents/oncall/responder.py`, read-only, tested in `agents/tests/test_oncall.py`) with a `telegram-direct` backup | Never timed end-to-end; needs a controlled failure (O4) | **yes** |
| O4 | Game day with controlled failure | 👥 | Plan: `docs/infra/GAME_DAY.md`, `RUNBOOKS.md`, `SLO.md`. **Not run.** The safe scenario is to scale the dev api to 0 (dev only, no user data) | Owner runs it and records the times | **yes** |
| O5 | Postmortem | 👥 | `docs/infra/postmortem-01.md` is an **empty template**. No incident is invented. Real candidate: the 17.12 failed deploy (numeric image tag, #411/#412), where prod stayed up | Write it from the real #411 timeline, or from the game day | yes |
| O6 | Backup and restore drill | 👥 | Automated daily backups, 14-day PITR and a weekly `pg_dump` (`backup-restore-drill.md`). The **drill log is empty**. A PITR restore creates a new paid cluster, so it was not run without authorization; the prod DB was not touched | Owner authorizes about 1 h of a restore cluster, runs the procedure, then deletes the cluster | **yes + budget** |

---

## 7. Phone-to-Dev: how to produce the real evidence (owner, about 30 min)

1. On a laptop with `gh auth login` and an agent CLI logged in, run `cd agents && uv sync`.
2. Set the bot variables in the terminal, **not in chat**: `DEVBOT_TOKEN`, `DEVBOT_ALLOWED_CHATS` and an LLM key with an approved budget. Then start `uv run python -m telegram_devbot.bot`.
3. From the phone, send a small real task, e.g. «Добавь подсказку к кнопке "Скопировать цитату"».
4. Wait for the reply with the issue, PR, DEV URL, tests, tokens, cost and run id. Take screenshots of the phone.
5. Run `uv run python -m orchestrator.cli show <run_id> > trace.txt`. Commit the trace and the screenshots under `presentation/` and fill the run fields in `dev-info.md`.

If no LLM budget is available, this row stays 👥, and that is what is presented.

---

## 8. Submission and security

| # | Requirement | Status | Evidence |
|---|---|---|---|
| S1 | Public repository | ✅ | https://github.com/240103175-rgb/zannote (public: true) |
| S2 | No secrets or `.env` in history or tree | ✅ | gitleaks over the full history: 0 leaks. Tracked env files: only `.env.example` and `apps/web/.env.local.example`. `dump.rdb` and `.next/` are git-ignored. The `.pem` in `integrations/certs/` is a public CA certificate |
| S3 | README, diagrams, quickstart, URLs | ✅ | `README.md`, `docs/START_HERE.ru.md`, mermaid diagrams in README and ORCHESTRATOR.md |
| S4 | `github-link.txt` for Moodle | ✅ | `github-link.txt` at the repo root |
| S5 | Presentation files | ◐ | `presentation/final_presentation.pdf`, `product-info.md`, `dev-info.md`, `infra-info.md`. Updated in this PR with verified numbers; missing items are marked as missing |
| S6 | No back-dating or history rewrite | ✅ | No force-push to `main`; the 3 commits without issues are left as they are (D8) |

---

## 9. Final classification

**Fully satisfied (verified):**
- walking skeleton and live product; positioning;
- spec-driven development: OpenAPI 3.1, generated client, drift gate; AGENTS/CLAUDE.md; ADRs; CI loops;
- 3 custom skills; orchestrator state and budget logic (unit tests); evals;
- resilience (timeouts, jitter, breakers), signed idempotent webhooks, contract tests;
- domain, TLS A+, ingress, managed K8s and registry, Trivy, probes/HPA/PDB, OIDC and secrets, PG/pooler/Valkey, migrations, CI/CD and rollback;
- secret scan; public repo; github-link.

**Partial:**
- gstack reviews (done, but after V1);
- issue traceability (3 early commits);
- external skills (19 installed, 8 used);
- DEV/PROD separation (shared node);
- Terraform plan previews;
- FinOps tables;
- load (1K and 5K only);
- unit economics (no infra cost);
- kill criteria, funnel, growth loop, pricing, feedback cycles, AI-era methods (2 of 3 with data);
- on-call alert path.

**Missing evidence (built, not demonstrated):**
- orchestrator worktree → PR → DEV run; DEV preview today;
- Grafana and OTel screenshots;
- Telegram alert on a phone.

**Human-only:**
- interviews, outreach, external users, expert scores, adilet benchmark;
- the phone-to-dev run;
- game day, postmortem, backup drill;
- billing numbers.

**Infra or budget blockers:**
- 10K–100K load (one node; autoscaler scale-up fails);
- a separate dev node or staging;
- the PITR restore cluster;
- the LLM budget for the phone run (Gemini budget spent);
- the Terraform CI service account.

---

## 10. Release candidate: what was checked and what the owner checks by hand (#420)

**Checked automatically on prod (17.12, read-only, after deploy `ded8cd4`): 13/13 PASS.**
- `/readyz` returns 200.
- The OpenAPI spec has the undo, unverified-stats, law-versions and law-metadata operations.
- Anonymous admin write → 401.
- The law versions endpoint says `current_text_only`.
- The hero wording is right; phone header controls are 36 px.
- The law page shows the current-text notice and the publication date.
- Screenshots: `docs/qa/prod-2026-12-17/`.

**Deployed after that and checked on prod (17.12, 14:50 UTC):**
- PR #418 (`241c630`) and PR #419 (`11c3ce3`): both `deploy-prod` runs succeeded.
- The prod check again gives **13/13 PASS**. Its lead check now looks for the new
  positioning text instead of the replaced one.
- The ru landing shows the "personal legal workspace" lede and the independence note in the
  footer; the old lead text is gone.
- Kazakh `/`, `/pricing` and `/library/labor-code`, on desktop and phone: **0 console errors**
  (before #419 the first two threw React hydration error #418). Prices are written `3 990`,
  `14 990`.
- A kk/ru/en crawl of 13 public pages: all 200, and the 404 page returns 404.

**Tests:** API 243, web vitest 112, Playwright 77, agents 28 — all green locally. CI is green on each PR.

**Rollback:** Argo Rollouts canary aborts on failed analysis. A bad merge is undone by reverting the PR: `deploy-prod` then ships the previous SHA. A failed build never replaces the running version (seen on 17.12).

**Owner's manual checklist on prod** (needs the owner's login; no test accounts are created on prod):

| # | Step | Expected |
|---|---|---|
| 1 | Open a contract review, scroll the findings | The bar with the counters stays at the top |
| 2 | Turn on "one by one" mode, use keys A / R / → | Accept / reject / next work; focus moves to the next finding |
| 3 | Accept a finding, reload the page, press "Undo" | The decision is undone after the reload too (stored on the server) |
| 4 | Decide every finding | The completion screen shows the counts. It does **not** say the contract is legally safe |
| 5 | Admin → library → a law → set the publication date and provenance, save | Saved; an audit-log row appears; a wrong date range shows a clear error |
| 6 | Switch the language to Қазақша, open `/pricing` and a contract | Dates are in Kazakh, numbers are written like `1 000`; no error overlay |
| 7 | Phone: header and landing | Icons are the same size; the title has no broken words |
| 8 | Payments | Polar checkout was tested by the owner in **sandbox** only; no real payment is made for the defense |
