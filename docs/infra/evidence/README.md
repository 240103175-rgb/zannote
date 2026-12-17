# Platform evidence (17 Dec 2026)

Each folder is the output of one run of the `platform-evidence` workflow (`.github/workflows/platform-evidence.yml`, `scripts/ci/evidence/`).
- **How it runs:** it uses GitHub OIDC and only the CI service account's Kubernetes roles. Everything is read-only except the opt-in drills.
- **Sanitizing:** secret values never leave the cluster; the files show key names and hashes only. The registry id is replaced by `REGISTRY_ID`.

| Run | What it shows |
|---|---|
| [50097572783](run-50097572783/evidence.md) | Read-only. DEV (DNS, HTTPS, namespaces, secrets, config fingerprints), Prometheus RED/USE, Postgres connections, a **real request trace** in Tempo, alert-path diagnostics |
| [50100588088](run-50100588088/evidence.md) | Opt-in drills: **DEV pod deletions** (api, worker) with recovery times, and a synthetic page into Alertmanager. The page was rejected (`UnsupportedMediaType`); fixed in #452 |
| [50105477463](run-50105477463/evidence.md) | After #448/#452 were deployed: **log ↔ trace correlation is live** (40 prod log lines with `trace_id` in 30 min; an `http_request` line leads to the same 7-span trace in Tempo). The drill page was accepted (HTTP 200) |
| [50107841271](run-50107841271/evidence.md) | Alert drill on the rebuilt responder: Alertmanager routed the page to `oncall-ai` and `telegram-direct`; the responder answered `POST /alertmanager 200` |

## Findings
| Area | Result |
|---|---|
| DEV | `dev.zannote.kz` resolves and answers HTTP 200 on `/` and `/api/readyz`, with a Let's Encrypt cert valid until 15.03.2027. The `zannote-dev` namespace runs api 1, web 1, worker 2. Its secrets come from Lockbox `zannote-dev-secrets`. It uses its own database name on the shared managed cluster, `ZN_LLM_MODE=fake` and `ZN_POLAR_MODE=fake`. **DEV does not use the prod database.** |
| Prod latency (5 min, real traffic) | p50 6 ms, p95 22 ms, p99 80 ms, measured in the API. 5xx ratio: no 5xx series in the window |
| Traces | Tempo holds real API traces. [Screenshot](run-50097572783/04-tempo-trace.png): `GET /v1/library`, 7 spans (`connect`, two `SELECT`, http send), 28 ms |
| Logs ↔ traces | 0 of 1194 prod log lines carried a `trace_id`. Root cause: there was no per-request JSON log. Fixed in #448 (`http_request` line with `trace_id`). **Re-check after deploy (run 50105477463): 40 lines with `trace_id` in 30 min; line → Tempo trace `3b56fba7…`, 7 spans** |
| Dashboards | [RED prod](run-50097572783/01-red-prod.png), [USE prod](run-50097572783/02-use-prod.png) (CPU/memory per pod, throttling, HPA, Postgres connections), [pod readiness](run-50097572783/03-k8s-pods-prod.png), [RED dev](run-50097572783/06-red-dev.png) |
| AI on-call | The responder had been in `InvalidImageName` for about 3d21h because the live Deployment still had the bootstrap placeholder image. Its secret was missing. Repaired by `oncall-repair` (#446) on 17.12 at 16:24 UTC (run 50100169029). It then accepted Alertmanager webhooks (`POST /alertmanager 200`). In the drill of run 50107841271 the expected `page handled` log line (#452) was **not seen** within the wait window; the cause is not established yet. |
| Telegram | Alertmanager's Telegram token is still the bootstrap placeholder: **319 of 319 sends failed** (run 50097572783); 322 of 323 counted as failed in run 50107841271 (the one extra "sent" is not confirmed as a delivered message). Phone delivery is **not working** until the owner stores a bot token (see the audit, §7). |
| DEV drills | Deleting the dev api pod: replacement Ready in **11.6 s**; dev `/api/readyz` returned 503, 503, then 200 (≈ 4 s of errors, because dev runs 1 replica). Deleting a dev worker pod: replacement Ready in **3.4 s**, no API impact. Prod pods were unchanged before and after. |
