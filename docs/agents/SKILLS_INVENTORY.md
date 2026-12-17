# Skills inventory

Third-party skills are pinned in `.claude/skills.lock.yaml` and installed per repo with
`./scripts/install-skills.sh` (into `.claude/skills/vendor/`, git-ignored). Our own skills are in
`.claude/skills/zannote-*` and are committed.

**Evidence rule:** a skill counts as "used" only when the Evidence column links to a PR, issue
comment, orchestrator run (`python -m orchestrator.cli show <run>`) or committed artifact that it
produced. Fill the column as you use each skill; never pre-fill it.

## Open-source skills from GitHub (19)

| # | Skill | Source (pinned) | Purpose in ZanNote | Wired into | Evidence |
|---|---|---|---|---|---|
| 1 | `office-hours` | [garrytan/gstack](https://github.com/garrytan/gstack) @87de8cc | Pressure-test wedge, ICP, problem framing | Product, before code | `docs/product/office-hours.md` (13.12 run → PRD v0.5 ICP, feature freeze) |
| 2 | `plan-ceo-review` | garrytan/gstack @87de8cc | Cut scope to the 10-star workflow | Product | `docs/product/ceo-review.md` (SCOPE REDUCTION, cuts confirmed) |
| 3 | `plan-design-review` | garrytan/gstack @87de8cc | UX friction of the cite→verify loop | Product/Design | `docs/product/design-review.md` → D1 mobile citation fix + `e2e/mobile-review.spec.ts` |
| 4 | `plan-eng-review` | garrytan/gstack @87de8cc | Data flows, failure modes | Orchestrator `eng_review` node | `docs/product/eng-review.md` → E1/E2 quota-refund and stale-review fixes (2 failing-first tests) |
| 5 | `qa` | garrytan/gstack @87de8cc | Real-browser QA of dev preview | Manual QA after `deploy_dev` | |
| 6 | `review` | garrytan/gstack @87de8cc | Pre-merge PR review | PR checklist | `docs/qa/skills-evidence/gstack-review-453.md` (17.12): checklist and critical pass on PR #453, inline by hand (helper binaries not installed, so the log and gate steps did not run). 1 finding: LLM-sourced `confidence` could forge log lines; fixed with a test |
| 7 | `webapp-testing` | [anthropics/skills](https://github.com/anthropics/skills) @c82f95b | Write/extend Playwright E2E | Orchestrator `dev` node (UI tasks) | `apps/web/e2e/` |
| 8 | `frontend-design` | anthropics/skills @c82f95b | Visual direction for landing/workspace | Web | design tokens in `globals.css` |
| 9 | `test-driven-development` | [obra/superpowers](https://github.com/obra/superpowers) @22f0b46 | Red→green discipline | Orchestrator `reproduce` node (bugs) | PR #430: failing test first for #429, watched fail, then fixed (`docs/qa/skills-evidence/README.md`, #431) |
| 10 | `systematic-debugging` | obra/superpowers @22f0b46 | Root-causing failures in QA loop | `dev` node retries | `docs/qa/skills-evidence/systematic-debugging-448.md`: 4 phases applied to "Loki has no trace_id" (17.12). Root cause: no per-request JSON log, not the query. Fixed test-first in #451 (issue #448) |
| 11 | `semgrep` | [trailofbits/skills](https://github.com/trailofbits/skills) @c8b8821 | SAST rules + triage | CI `security` job, red-team node | `docs/qa/skills-evidence/semgrep-2026-12-17/` (17.12 run, ToB + elttam rules, 6 findings triaged as false positives; registry rules blocked here, run in CI; #431) |
| 12 | `differential-review` | trailofbits/skills @c8b8821 | Security review of a diff | Red-team node | `docs/qa/skills-evidence/differential-review-pr393.md` (review of #393 → real bug #429, fixed in #430); second review of PR #409, #435 → race in the version overlap check fixed |
| 13 | `supply-chain-risk-auditor` | trailofbits/skills @c8b8821 | Dependency risk review | Monthly dependency PR | `docs/qa/skills-evidence/` (17.12 run on api + web, #425; advisory coverage limited by network, stated) |
| 14 | `terraform-style-guide` | [hashicorp/agent-skills](https://github.com/hashicorp/agent-skills) @5e30fa5 | HCL conventions | `infra/terraform` | `docs/qa/skills-evidence/README.md` (17.12 checklist, #425 → 15 missing descriptions added; renames and lock file listed, not done) |
| 15 | `terraform-test` | hashicorp/agent-skills @5e30fa5 | `terraform test` for modules | `infra/terraform/tests` | |
| 16 | `terraform-skill` | [antonbabenko/terraform-skill](https://github.com/antonbabenko/terraform-skill) @f5a1959 | Module structure, state, CI | `infra/terraform` | |
| 17 | `otel-instrumentation` | [dash0hq/agent-skills](https://github.com/dash0hq/agent-skills) @845df26 | Spans, metrics, log correlation | `apps/api/app/core/telemetry.py` | `docs/qa/skills-evidence/README.md` (17.12, #435 → explicit AlwaysOn sampler, semconv resource attributes from Helm, test `test_telemetry_resource.py`) |
| 18 | `otel-collector` | dash0hq/agent-skills @845df26 | Collector pipelines, sampling | `infra/observability/otel-collector.values.yaml` | `docs/qa/skills-evidence/otel-collector-review.md` (17.12 review: 5 rules pass, 2 findings recorded, not applied; #431) |
| 19 | `k6-browser-test` / `k6-playwright-converter` / `k6-load-test` | [grafana/xk6-subcommand-agent](https://github.com/grafana/xk6-subcommand-agent) @a331442 | Turn Playwright flows into k6/browser + protocol load scripts | `load-testing/` | `k6-load-test`: `docs/qa/skills-evidence/README.md` (17.12, #435 → abortOnFail stop conditions in `hybrid.js`, checked with `k6 inspect`) |

## Custom skills built by the team (3)

| Skill | Path | What it does | Wired into | Evidence |
|---|---|---|---|---|
| `zannote-invariants` | `.claude/skills/zannote-invariants/` | Static AST check (every route with an id parameter calls `require_role`/ownership), SQL checks of citation/quota invariants, review checklist I1–I8 | `eng_review` + `qa` nodes, CI | Self-test: injected an unguarded route → `BROKEN I3/I7` |
| `zannote-contract-drift` | `.claude/skills/zannote-contract-drift/` | D1 spec⇄code, D2 TS client⇄spec, D3 models⇄migrations, D4 raw `fetch`, D5 untested operations | CI `contract` job, `dev` node | First run found 2 untested operations (`/v1/auth/logout`, `/v1/auth/google/callback`) → tests added |
| `zannote-redteam` | `.claude/skills/zannote-redteam/` | Adversarial checklist + live probes (IDOR, SSRF, prompt injection, tsquery injection, rate limits, webhook forgery) | `qa` node, game days | First run found the citation validator missed «статью N» → fixed, see `REDTEAM_LOG.md` |
