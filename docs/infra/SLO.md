# SLOs

| SLI | Objective | Window | Alert |
|---|---|---|---|
| API availability (non-5xx / all) | 99.5 % | 30 days (error budget ≈ 3.6 h) | fast burn 14.4× (1h & 5m), `ApiHighErrorRate` > 5 % for 1 min |
| Read latency p95 (GET) | ≤ 300 ms | 5 min | `ApiReadLatencyP95` |
| Answer latency p95 (end-to-end RAG) | ≤ 8 s | 10 min | `AnswerLatencyP95` |
| Phone page time-to-alert | < 2 min | per incident | measured in game days (Alertmanager `group_wait` 10 s) |
