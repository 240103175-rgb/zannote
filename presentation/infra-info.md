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

| Tier | RPS | read p50 / p95 | ask p95 | LCP p95 | failed requests | api pods | bottleneck |
|---|---|---|---|---|---|---|---|
| 1K (100 + 2 browser VUs) | 16.0 | 245 / 316 ms | 1 080 ms | 1 270 ms | 0.00 % | HPA 1 → 3 | none; the 240 ms floor is the network to the runner |
| 5K (500 + 3 browser VUs) | 51.7 | 1 455 / 7 473 ms | 8 993 ms | 1 101 ms | 0.39 % | HPA wants more, pods **Pending** | one 2-vCPU apps node shared by prod + dev; autoscaler scale-up fails |
| 10K – 100K | **not run** | | | | | | needs more nodes and compute quota (paid, not authorized); running it now would only degrade prod |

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
