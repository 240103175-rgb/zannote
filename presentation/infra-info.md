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
failures (`docs/infra/RUNBOOKS.md`) · secret scan of the full history: 0 leaks.

**Not done yet (no numbers are shown because none were measured):** backup/restore drill
(RTO/RPO) needs an authorized temporary restore cluster · game day (alert → phone time) not run ·
`postmortem-01.md` is still a template · 10K+ load tiers.
