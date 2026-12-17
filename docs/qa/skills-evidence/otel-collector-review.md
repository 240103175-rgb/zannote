# OTel Collector config review

Skill: `otel-collector` (dash0hq/agent-skills @ 845df26), run 17.12.2026 for issue #431.
Target: `infra/observability/otel-collector.values.yaml` (Helm chart `open-telemetry/opentelemetry-collector`
0.111.0, installed by `infra/bootstrap.sh`).

Read-only review against the skill's rules. Nothing was changed in the cluster: this session has no
cluster access, and an untested change to the production collector is not worth the risk on release day.

| Skill rule | Our config | Result |
|---|---|---|
| `memory_limiter` first in every pipeline | first in traces, metrics, logs | ✅ |
| One pipeline per signal | traces, metrics, logs separate | ✅ |
| Every declared component is in a pipeline | all receivers, processors, exporters are wired | ✅ |
| Same resource enrichment on every signal | `kubernetesAttributes` preset adds `k8sattributes` to all pipelines | ✅ |
| PII stays out of telemetry | `attributes/redact` drops `authorization`, `user.email`, hashes `db.statement` on traces and logs | ✅ (matches AGENTS.md rule 7) |
| Tail sampling needs all spans of a trace on one instance (`rules/sampling.md`) | `tail_sampling` runs on **2 replicas** behind a plain Service, no `load_balancing` exporter | ⚠️ **Finding C1** |
| Use exporter `sending_queue` with `file_storage`, not the `batch` processor (`rules/processors.md`) | `batch` processor, in-memory | ⚠️ **Finding C2** |
| Canonical component names (`otlp_grpc`, `otlp_http`, `k8s_attributes`) | old aliases (`otlp/tempo`, `otlphttp/loki`) | ℹ️ C3: aliases still work; the rename needs collector ≥ v0.153, check the chart's image first |

## C1 — tail sampling on two replicas (medium)

Each api/worker pod holds one long-lived gRPC connection to one collector replica. Spans of a
single-service request usually stay together. A trace that crosses services (web → api → arq worker)
can be split across both replicas. Each replica then decides on its own half: an error in the worker
can be kept while the api half of the same trace is dropped by the 20 % probabilistic policy.

Options, in order of effort:
1. `replicaCount: 1` for the sampling tier (simplest; we already run one apps node).
2. Two tiers: a stateless first tier with the `load_balancing` exporter (routing by `traceID`) in front of
   the sampling tier, as in `rules/sampling.md`.

## C2 — in-memory batching (low)

On a collector restart (rollout, OOM) the `batch` buffer is lost: up to 5 s of telemetry. Moving to
`sending_queue: { batch: {} }` with `file_storage` needs a volume and a collector ≥ v0.138.

## Not done

C1–C3 are recorded here and not applied: they need a rollout to the observability namespace and a
check in Grafana, which this session cannot reach.
