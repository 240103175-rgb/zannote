# Infrastructure (max 3 pages)

![diagram](diagrams/3-infrastructure.png)

## Topology
Yandex Cloud **kz1** (required by the .kz rules): Managed Kubernetes (system / apps-autoscaled /
loadgen-preemptible pools) · Container Registry (Trivy-gated) · Managed PostgreSQL 16 + pgvector
via the Odyssey transaction pooler · Managed Valkey · Lockbox + External Secrets · Cloud DNS ·
DDoS-protected ingress IP → ingress-nginx (TLS 1.2/1.3, HSTS, CSP, ModSecurity CRS, per-route
rate limits and body caps) → api (Argo Rollouts canary) / web / worker. 100 % Terraform; GitHub
Actions authenticate through OIDC workload identity federation.

## Observability
OTel collector → Tempo / Loki / Prometheus → Grafana (`obs.zannote.kz`): RED + USE dashboards,
trace_id-correlated JSON logs (PII-redacted), SLO burn-rate alerts → Alertmanager → AI on-call
responder → Telegram.

## Load tests (`docs/load-testing/REPORT.md`)
| Tier | RPS | read p95 | ask p95 | LCP p75 | errors | pods | bottleneck → fix |
|---|---|---|---|---|---|---|---|
| 1K … 100K | | | | | | | |

## Reliability proof
TLS A+ (`docs/infra/tls-proof.png`) · backup/restore drill (RTO __, RPO __) · game day: pod kill +
Gemini outage (alert → phone in __ s) · postmortem-01 · runbooks for the top 5 failures.
