# Infrastructure (max 3 pages)

![diagram](diagrams/3-infrastructure.png)

## Topology
Yandex Cloud **kz1** (required by the .kz rules): Managed Kubernetes (system / apps-autoscaled /
loadgen-preemptible pools) · Container Registry (Trivy-gated) · Managed PostgreSQL 16 + pgvector
via the Odyssey transaction pooler · Managed Valkey · Lockbox + External Secrets · Cloud DNS ·
public ingress IP (the paid DDoS-protected IP is off in the grant profile) → ingress-nginx (TLS 1.2/1.3, HSTS, CSP, ModSecurity CRS, per-route
rate limits and body caps) → api (Argo Rollouts canary) / web / worker. 100 % Terraform; GitHub
Actions authenticate through OIDC workload identity federation.

## Observability
OTel collector → Tempo / Loki / Prometheus → Grafana (`obs.zannote.kz`): RED + USE dashboards,
trace_id-correlated JSON logs (PII-redacted), SLO burn-rate alerts → Alertmanager → AI on-call
responder → Telegram.

**Verified live on 17.12** (`docs/infra/evidence/`, workflow `platform-evidence`):
- **Traces and metrics:** a real request trace in Tempo (`GET /v1/library`, 7 spans incl. SQL, 28 ms). Prod p50/p95/p99 is 6/22/80 ms. RED/USE dashboards and pod readiness are captured as screenshots.
- **DEV:** reachable over HTTPS, in a separate namespace, with its own secrets and DB name, and a fake LLM and billing.
- **Found and fixed:** request logs carried no `trace_id` (#448), and the AI on-call responder had never started (placeholder image and missing secret, #446).
- **Not working yet:** Telegram delivery. The alert bot token is still a placeholder, so 319 of 319 sends failed. It needs the owner's bot token.

## Load tests (`docs/load-testing/REPORT.md`)
Real runs on the cluster (15.12, `load-test` workflow, fake LLM, runner outside KZ adds ≈ 240 ms):

| Tier | RPS | read p50 / p95 | ask p95 | LCP p75 | failed requests | api pods | bottleneck |
|---|---|---|---|---|---|---|---|
| 1K (100 + 2 browser VUs) | 16.0 | 245 / 316 ms | 1 080 ms | 1 275 ms | 0.00 % | HPA 1 → 3 | none; the 240 ms floor is the network to the runner |
| 5K (500 + 3 browser VUs) | 51.7 | 1 455 / 7 473 ms | 8 993 ms | 1 100 ms | 0.39 % | HPA wants more, pods **Pending** | one 2-vCPU apps node shared by prod + dev; autoscaler scale-up fails |
| 1K local (100 + 2, one 4-vCPU box) | 17.0 | 16–30 ms (p95) | 41–79 ms | ~0.1 s (p50) | 0.12 % → 0 | 2 uvicorn workers | uvicorn keep-alive 5 s < ingress 60 s → sporadic 502; keep-alive 75 s (#88) |
| 10K – 100K | **not run** | | | | | | decision 17.12 (#421): needs more nodes and compute quota (paid, not authorized); 25K+ also the in-cluster k6-operator pool; running 10K now would only degrade prod |

Run [49498622357](https://github.com/240103175-rgb/zannote/actions/runs/49498622357) (5K). Postgres
connections stayed bounded (17 → 90) through the pooler, so the DB was not the limit.

## Reliability proof
**Done:** SSL Labs **A+** on zannote.kz and api.zannote.kz (`docs/infra/tls-proof.png`, run
49497690589) · 86 successful prod deploys with Argo Rollouts canary · a failed deploy on 17.12
(numeric image tag) left prod on the previous version; fixed in #412 · runbooks for the top
failures (`docs/infra/RUNBOOKS.md`) · secret scan of the full history: 0 leaks ·
**postmortem-01** written from that real deploy incident (`docs/infra/postmortem-01.md`) ·
**DEV drills (17.12):** a deleted dev api pod was replaced in 11.6 s (≈ 4 s of 503 on the single dev replica), a deleted worker pod in 3.4 s; prod untouched ·
Terraform CI refuses to auto-apply a plan with deletions (#439).

**Not done yet (no numbers are shown because none were measured):** backup/restore drill
(RTO/RPO) needs an authorized temporary restore cluster, and the weekly `pg_dump` described earlier was never implemented (`backup-restore-drill.md`) ·
alert → phone time: Telegram token missing · 10K+ load tiers.

## FinOps (actual billing, 13–17.12)
The owner's billing export, sanitized: `docs/infra/finops/billing-2026-12-13_17.md`.
- Consumption: **27 272 ₸**, of which Compute 30.8 %, the K8s master 21.3 %, PostgreSQL 21.1 % and Valkey 19.3 %.
- The grant covered **100 %**; **0 ₸ payable**.
- Run-rate ≈ **200 000 ₸/month**; this is a forecast. The optimization list and the 1K/10K/100K model are in `docs/product/financial-model.md`.
