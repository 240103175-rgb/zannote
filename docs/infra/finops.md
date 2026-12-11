# Cloud FinOps

Prices: Yandex Cloud Kazakhstan region price list (KZT), checked on the day of the estimate.
Fill the cells with real numbers from the price list and the billing console; don't estimate
from memory. The budget alert is set in Billing → Budgets (50 / 80 / 100 % → email + Telegram).

## Idle baseline (24/7)
| Resource | Spec | Qty | KZT / month |
|---|---|---|---|
| Managed Kubernetes master | zonal, basic | 1 | |
| Node pool `system` | 4 vCPU / 8 GB, standard-v3 | 2 | |
| Node pool `apps` (min) | 4 vCPU / 8 GB | 2 | |
| Managed PostgreSQL | s3-c4-m16, 64 GB SSD, 2 hosts | 1 | |
| Managed Valkey | hm3-c2-m8 | 1 | |
| Public IP with DDoS protection | | 1 | |
| Network Load Balancer | | 1 | |
| Object Storage + Container Registry | ~20 GB | | |
| **Total idle** | | | |

## Peak load-test window (per run, e.g. the 100K tier for 30 min)
| Resource | Spec | Qty × hours | KZT |
|---|---|---|---|
| `apps` pool at HPA max | 4 vCPU / 8 GB | 8 × 0.5 h | |
| `loadgen` pool (**preemptible**, ~70 % cheaper) | 8 vCPU / 16 GB | 8 × 0.5 h | |
| Egress | | | |
| **Total per run** | | | |

## Optimizations in place
- `loadgen` pool is preemptible and scaled to 0 outside test windows (`loadgen_nodes_max = 0`).
- Load tests run with `ZN_LLM_MODE=fake`: $0 LLM spend at any tier.
- The cluster autoscaler shrinks `apps` back to 2 nodes after HPA scales in (5 min stabilization).
- Dev shares the prod Postgres cluster (separate DB) to avoid a second managed cluster.
- Unit economics per user: `docs/product/unit-economics.md`.
