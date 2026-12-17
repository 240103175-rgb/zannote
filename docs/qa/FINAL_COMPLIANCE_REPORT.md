# Final compliance report — AI-Native Production Engineering (17.12.2026, 18:10 UTC)

This report is built from `docs/qa/UNIVERSITY_REQUIREMENTS_AUDIT.md`. The audit is the full source: evidence text, links, history. Every row below matches the audit row with the same ID.

**Status mapping:**
- **COMPLETE** — verified evidence exists.
- **PARTIAL** — built or done in part.
- **BLOCKED** — waits on the owner, external people or a budget.
- **MISSING** — not started.

**Score.** The score below is **our own conservative estimate, not the official grade**.
- *Rule-of-thumb points* count COMPLETE as 1 and PARTIAL as 0.4, weighted by each part's points.
- The *conservative estimate* then rounds down further. The reasons: interviews and external users weigh more in Part 1, and Phone-to-Dev is a headline item of Part 2.

## Summary

| Part | Items | COMPLETE | PARTIAL | BLOCKED/MISSING | Rule-of-thumb points | Conservative estimate |
|---|---|---|---|---|---|---|
| Product (30) | 13 | 2 | 9 | 2 | 12.9 | **11** |
| Development (40) | 23 | 16 | 6 | 1 | 32.0 | **30** |
| Infrastructure (30) | 20 | 13 | 6 | 1 | 23.1 | **21** |
| **Total** | 56 | | | | 68.0 | **62 / 100** |


## Market validation methods (the six approved methods)
| Method | Status | Evidence |
|---|---|---|
| Anti-wrapper / kill-the-prompt | PARTIAL | `docs/product/anti-wrapper.md`: 12 workflow steps mapped to code, tests and screenshots. **The side-by-side against a generic LLM on the same documents is not run**: the Gemini budget is spent and no other LLM budget was approved |
| Competitor pain mining | PLANNED | Scripts only (`docs/product/pain-mining/`); **no collected complaints** (the target is ≥ 100) |
| Fake-door / checkout analytics | PARTIAL | Polar checkout is live in **sandbox**; prod has 30 visits, 0 with UTM, 0 checkouts by external users (`user-metrics-2026-12-17.md`) |
| Outreach | PLANNED | `outreach.md` template; no sent / replied numbers |
| Concierge sessions | PLANNED | `concierge-pilot.md` script; none held |
| Design-partner commitments | MISSING | No LOIs, no pilot teams |
| *AI-era methods with data* | DONE | gstack office-hours / CEO / design / eng reviews (scope reduction, fixes); 32-contract legal benchmark with real Gemini (citations 37/37 real, precision 0.87, recall 0.81). **Automated grading, not lawyer validation** |

## Customer development
- The owner states that **15 interviews** were held. The notes have **not been handed over**, so `docs/product/cusdev-log.md` is still empty.
- No synthesis or hypothesis verdicts can be written without inventing answers, so none were written.

## External users (read-only prod audit, run 50116953726)
- 55 accounts ever created, 44 deleted (CI smoke accounts), 11 active:
  - team 2;
  - test 1;
  - university/course 2;
  - **external candidates 6**, all on public mail and pending the owner's check.
- 4 activated (67 %); 2 finished a first contract review; 0 paid (Polar sandbox).
- 0 UTM-attributed signups.
- D7 is not measurable yet: the first signup was on 15.12.
- B2B pilot teams: **0**.
- **≥ 14 more external users are needed** to reach 20.

## Feedback → ship
Three cycles of under 2 h each, from issue to production, with tests: `docs/product/feedback-to-ship.md`. **All three come from owner feedback, not from customers.**

## Blocked items and what unblocks them
| Item | Blocker | Owner action |
|---|---|---|
| Interviews (P5, P3) | Notes not provided | Hand over the notes; they are recorded anonymized |
| External users (P7) | 6 of 20 | Invite ≥ 14 real users; confirm the 6 in the admin panel |
| Phone-to-Dev (D14) | Needs the owner's Claude Code login and Telegram in a Codespace | `bash scripts/devbot.sh`, then message `@zannote_dev_bot` |
| Phone alert < 2 min (O3, A4) | Alertmanager's Telegram token is a placeholder | `gh secret set ONCALL_TG_TOKEN -R 240103175-rgb/zannote`, then run `oncall-repair` and the alert drill |
| Backup restore (O6) | Needs a paid temporary cluster | Approve the budget, then `scripts/evidence/restore_drill.sh` |
| Load 10K–100K (I14) | Cluster capacity and budget | Approve the bigger node pool and the test window |
| Unit economics, FinOps (P12, I13) | No billing access from CI | Export monthly spend from the Yandex Cloud billing console |
| Anti-wrapper LLM side-by-side | No LLM budget left | Approve a small budget (≈ 100 requests) |
## Part 1 — Product (30)

| ID | Requirement | Status | Evidence (paths, issues, runs) | Verification | Remaining work | Human? |
|---|---|---|---|---|---|---|
| P1 | Four gstack reviews before code (office hours, CEO, design, eng) | **PARTIAL** | `ceo-review.md`, `design-review.md`, `docs/product/office-hours.md`, `e2e/mobile-review.spec.ts` (audit P1) | repo docs + GitHub API | Say it openly at the defense | no |
| P2 | Competitive teardown | **PARTIAL** | `docs/product/competitive-teardown.md` (audit P2) | repo docs + GitHub API | Re-check competitor prices and features before the defense | yes (light) |
| P3 | Kill / pivot criteria | **PARTIAL** | `docs/product/cusdev-synthesis.md` (audit P3) | repo docs + GitHub API | Fill them after interviews | yes |
| P4 | Walking skeleton → live product | **COMPLETE** | ` 15/15 success; prod check 13/13 PASS (` (audit P4) | repo docs + GitHub API | — | no |
| P5 | Customer interviews (≥ 15) | **BLOCKED** | `cusdev-log.md` (audit P5) | repo docs + GitHub API | Owner hands over the actual notes; they are recorded anonymized in `cusdev-log.md` | yes |
| P6 | Funnel and analytics | **PARTIAL** | `docs/product/user-metrics-2026-12-17.md`; run 50116953726 (audit P6) | repo docs + GitHub API | Tagged outreach; D7 after 22.12 | yes |
| P7 | External users / traction (≥ 20 users or ≥ 5 B2B pilots) | **BLOCKED** | run 50116953726 (audit P7) | repo docs + GitHub API | ≥ 14 more real external users (or 5 pilot teams) | yes |
| P8 | Growth loop | **PARTIAL** | `/a/<slug>`, `unit-economics.md` (audit P8) | repo docs + GitHub API | No measured loop conversion | yes |
| P9 | Pricing experiments | **PARTIAL** | see audit row (audit P9) | repo docs + GitHub API | Run a fake-door or price test with real visitors | yes |
| P10 | Feedback → ship cycles | **PARTIAL** | `presentation/product-info.md`; #404 #405 #406 #408 #414 (audit P10) | repo docs + GitHub API | Record ≥ 2 user-feedback → PR cycles | yes |
| P11 | ≥ 3 AI-era validation methods with evidence | **PARTIAL** | `EXPERT_REVIEW.csv`, `anti-wrapper.md`, `benchmark-vs-adilet.md`, `concierge-pilot.md`; #417 (audit P11) | repo docs + GitHub API | Run `benchmark-vs-adilet.md` by hand (free, about 1 h) and get one lawyer to fill `EXPERT_REVIEW.csv` | yes |
| P12 | Unit economics | **PARTIAL** | `docs/product/unit-economics.md`, `unit_economics.py` (audit P12) | repo docs + GitHub API | Fill infra ₸/month from the Yandex billing console (owner access), then rerun the script | yes (billing access) |
| P13 | Positioning: an independent workspace, not an adilet wrapper | **COMPLETE** | #414 #418 (audit P13) | repo docs + GitHub API | — | no |

## Part 2 — Development (40)

| ID | Requirement | Status | Evidence (paths, issues, runs) | Verification | Remaining work | Human? |
|---|---|---|---|---|---|---|
| D1 | Spec-driven development | **COMPLETE** | `docs/specs/` (audit D1) | CI runs, tests, code | — | no |
| D2 | OpenAPI 3.1 generated from code | **COMPLETE** | `apps/api/scripts/openapi.py`, `docs/specs/openapi.yaml` (audit D2) | CI runs, tests, code | — | no |
| D3 | Generated typed client | **COMPLETE** | `apps/web/src/lib/api/schema.d.ts`, `client.ts` (audit D3) | CI runs, tests, code | — | no |
| D4 | Drift gates in CI | **COMPLETE** | see audit row (audit D4) | CI runs, tests, code | — | no |
| D5 | AGENTS.md / CLAUDE.md | **COMPLETE** | `AGENTS.md`, `CLAUDE.md` (audit D5) | CI runs, tests, code | — | no |
| D6 | ADRs | **COMPLETE** | `docs/adr/0001` (audit D6) | CI runs, tests, code | — | no |
| D7 | Automated verification loops | **COMPLETE** | see audit row (audit D7) | CI runs, tests, code | — | no |
| D8 | GitHub Issue traceability | **PARTIAL** | `issue-policy.yml` (audit D8) | CI runs, tests, code | Mention them openly at the defense | no |
| D9 | External skills: ≥ 10 installed and used | **PARTIAL** | `.claude/skills.lock.yaml`, `docs/agents/SKILLS_INVENTORY.md`, `docs/qa/skills-evidence/`; #426 (audit D9) | CI runs, tests, code | Use 2+ more on real tasks and link the PR each produced | partly |
| D10 | Custom skills (3) | **COMPLETE** | `.claude/skills/zannote-invariants` (audit D10) | CI runs, tests, code | — | no |
| D11 | Orchestrator: persisted state, conditional transitions | **COMPLETE** | `agents/orchestrator/`, `agents/tests/test_orchestrator.py`, `graph.py`, `store.py` (audit D11) | CI runs, tests, code | — | no |
| D12 | Orchestrator: retry, token and cost budgets | **COMPLETE** | `test_orchestrator.py` (audit D12) | CI runs, tests, code | Never exercised by a real run | no |
| D13 | Worktrees, QA loop, human approval gate, evidence PR | **PARTIAL** | see audit row (audit D13) | CI runs, tests, code | One real run (D14) | yes |
| D14 | Phone-to-Dev pipeline (Telegram → validation → spec → review → code → QA → PR → DEV deploy → Telegram reply with URL, issue, PR, tests, tokens, cost, run id) | **BLOCKED** | `agents/telegram_devbot/bot.py`, `docs/agents/TELEGRAM_BOT.ru.md`, `presentation/dev-info.md` (audit D14) | CI runs, tests, code | The owner runs `bash scripts/devbot.sh` in a Codespace and sends one task from the phone (§7b) | yes |
| D15 | Auto DEV deploy | **COMPLETE** | `/api/readyz`, `deploy-dev.yml`, `docs/infra/evidence/run-50097572783`; run 50097572783 (audit D15) | CI runs, tests, code | — | no |
| D16 | LLM evals / red team | **COMPLETE** | `REDTEAM_LOG.md`, `docs/agents/EVALS.md`, `docs/qa/legal-bench/` (audit D16) | CI runs, tests, code | — | no |
| A1 | Gemini | **COMPLETE** | see audit row (audit A1) | CI runs, tests, code | — | — |
| A2 | Polar payments | **PARTIAL** | `app/integrations/polar.py`, `tests/integration/test_billing_lifecycle.py` (audit A2) | CI runs, tests, code | — | — |
| A3 | Google OAuth | **PARTIAL** | `app/integrations/google_oauth.py` (audit A3) | CI runs, tests, code | — | no |
| A4 | Telegram (alerts / bot) | **PARTIAL** | `app/integrations/telegram.py`, `routes/telegram.py`; run 50097572783 (audit A4) | CI runs, tests, code | Owner stores a bot token (§7) | yes |
| A5 | Timeouts, backoff + full jitter, circuit breakers | **COMPLETE** | `app/core/resilience.py`, `fetcher.py`, `gemini.py`, `polar.py` (audit A5) | CI runs, tests, code | — | no |
| A6 | Signed webhooks and idempotency | **COMPLETE** | `routes/billing.py`, `test_billing_lifecycle.py` (audit A6) | CI runs, tests, code | — | no |
| A7 | Mocks and contract tests | **COMPLETE** | `fake_judge.py`, `tests/unit/test_integration_contracts.py` (audit A7) | CI runs, tests, code | — | no |

## Part 3 — Infrastructure (30)

| ID | Requirement | Status | Evidence (paths, issues, runs) | Verification | Remaining work | Human? |
|---|---|---|---|---|---|---|
| I1 | .kz domain and subdomains | **COMPLETE** | see audit row (audit I1) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I2 | HTTPS, HSTS, cert renewal, SSL Labs | **COMPLETE** | `docs/infra/tls-proof.md` (audit I2) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I3 | NGINX ingress: rate limits, headers, body limits | **COMPLETE** | `infra/platform/ingress-nginx.values.yaml`, `templates/ingress.yaml` (audit I3) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I4 | Managed Kubernetes and registry | **COMPLETE** | `infra/terraform/kubernetes.tf` (audit I4) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I5 | Hardened Dockerfiles and Trivy | **COMPLETE** | `ci.yml` (audit I5) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I6 | Probes, limits, HPA, PDB | **COMPLETE** | `scaling.yaml`, `templates/api.yaml`, `worker-web.yaml` (audit I6) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I7 | DEV / PROD separation | **PARTIAL** | ` / `, `docs/infra/evidence/` (audit I7) | live cluster via CI (platform-evidence) / Terraform | Separate node group / DB cluster (paid) | budget |
| I8 | Terraform, remote state, plan previews | **PARTIAL** | `infra/terraform/`; #439 (audit I8) | live cluster via CI (platform-evidence) / Terraform | Owner sets the CI service account + state secrets | yes |
| I9 | OIDC and secrets | **COMPLETE** | `infra/billing/apply-budget.sh`, `infra/platform/external-secrets.yaml` (audit I9) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I10 | Managed PostgreSQL, Odyssey pooler, Valkey | **COMPLETE** | see audit row (audit I10) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I11 | Queues and safe migrations | **COMPLETE** | `migrate-job.yaml` (audit I11) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I12 | CI/CD and rollback | **COMPLETE** | #412 (audit I12) | live cluster via CI (platform-evidence) / Terraform | — | no |
| I13 | FinOps and budget alert | **PARTIAL** | `finops.md`, `infra/billing/budget.json` (audit I13) | live cluster via CI (platform-evidence) / Terraform | Fill from the billing console | yes |
| I14 | Load 1K → 100K | **PARTIAL** | `docs/load-testing/REPORT.md` (audit I14) | live cluster via CI (platform-evidence) / Terraform | Raise `apps_nodes` and the compute quota (costs money and needs authorization), then rerun 5K → 10K | budget |
| O1 | OTel traces, metrics, logs, correlation | **COMPLETE** | `GET /v1/library`, `docs/infra/evidence/`; #448; run 50105477463 (audit O1) | live cluster via CI (platform-evidence) / Terraform | — | no |
| O2 | RED/USE dashboards, Grafana protected | **COMPLETE** | `02-use-prod.png`, `03-k8s-pods-prod.png`, `06-red-dev.png`, `docs/infra/evidence/run-50097572783/01-red-prod.png`; run 50097572783 (audit O2) | live cluster via CI (platform-evidence) / Terraform | — | no |
| O3 | Phone alert within 2 min, read-only AI diagnosis | **PARTIAL** | `POST /alertmanager 200`; #446 #452; run 50100169029, run 50105477463 (audit O3) | live cluster via CI (platform-evidence) / Terraform | Owner stores the bot token, then run the drill and screenshot the phone (§7) | yes |
| O4 | Game day with controlled failure | **PARTIAL** | `/api/readyz`; run 50100588088 (audit O4) | live cluster via CI (platform-evidence) / Terraform | Alert → phone timing (needs the token) | yes |
| O5 | Postmortem | **COMPLETE** | `docs/infra/postmortem-01.md`; #411 #412 (audit O5) | live cluster via CI (platform-evidence) / Terraform | — | no |
| O6 | Backup and restore drill | **BLOCKED** | ` described earlier was never implemented, only its bucket exists. The latest backup cannot be read from CI (no Managed PostgreSQL role). A restore needs a new paid cluster: **not run, RTO/RPO not measured** (` (audit O6) | live cluster via CI (platform-evidence) / Terraform | Owner runs `yc managed-postgresql cluster list-backups`; authorizes a ~1 h restore cluster | yes + budget |
