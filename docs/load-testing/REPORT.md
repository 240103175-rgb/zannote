# Load-testing report — 1K → 100K users

Suite: `load-testing/` (k6 protocol VUs + k6/browser real Chromium VUs in one hybrid test).
Run a tier: `make load TIER=10k TARGET=https://dev.zannote.kz`, then
`./snapshot_infra.sh 10k && python report.py` to refresh the table below.

**Status (15.12.2026):** every row in the table comes from a real run. smoke, 1K and 5K were
run against `https://dev.zannote.kz` on Yandex Cloud kz1 (real DNS, Let's Encrypt TLS, the
ingress → api/web/worker → Managed PostgreSQL / Valkey path) by the `load-test` workflow from a
GitHub-hosted runner: smoke [49495659279](https://github.com/240103175-rgb/zannote/actions/runs/49495659279),
1K [49496977686](https://github.com/240103175-rgb/zannote/actions/runs/49496977686),
5K [49498622357](https://github.com/240103175-rgb/zannote/actions/runs/49498622357).
Raw k6 summaries and Prometheus snapshots are in `load-testing/results/{smoke,1k,5k}-*`.
10K and above were **not run**; see "Cluster runs" below for why.

## Method (Little's Law)
| Symbol | Value | Meaning |
|---|---|---|
| U | tier size | users active in the peak hour |
| S | 6 min | average session length → concurrent sessions C = U·S/60 = 0.1·U |
| Z | 8 s (4–12 s uniform) | think time between actions |
| R | ≈ 0.3 s | response time; per-session rate = 1/(Z+R) ≈ 0.12 req/s |
| X | C · 0.12 | target throughput: 1K → ~12 RPS … 100K → ~1 200 RPS |

Closed model: one protocol VU = one session, so protocol VUs = C. Browser VUs are a fixed
sample of real Chromium sessions (2 → 15) to measure LCP/FCP and UI errors **under** that load.

Personas (weighted): readers 60 % (list → open notebook → sources → cited chunk → public answer
page), creators 25 % (create notebook → paste law → ask → publish), power users 10 % (rapid
questions + citations), async-heavy 5 % (100 KB documents → ingestion worker and queue).
Real auth tokens (dev-login per VU), dynamic payloads (no dedup short-circuit), and
`ZN_LLM_MODE=fake` on the load environment so metered APIs (Gemini) are never hit.
402 (free quota), 409 (duplicate) and 429 (rate limit) count as correct behaviour.
`GET /healthz` is never called.

## Results
<!-- TABLE:START -->
| Tier | Target users | VUs (protocol + browser) | Achieved RPS | Read API p50 / p95 / p99 | Ask p95 | LCP / FCP (browser) | Error % | DB CPU / conns | API pods (HPA) | Cost est. |
|---|---|---|---|---|---|---|---|---|---|---|
| smoke | 100 | 5 (1 browser) | 0.5 | 246 ms / 328 ms / 335 ms | 376 ms | 1,297 ms / 1,297 ms | 0.00 % | —% / 6 | 1 | see docs/infra/finops.md |
| 1k | 1,000 | 102 (2 browser) | 16.0 | 245 ms / 316 ms / 378 ms | 1,080 ms | 1,275 ms / 1,270 ms | 0.00 % | —% / 17 | 4 | see docs/infra/finops.md |
| 5k | 5,000 | 503 (3 browser) | 51.7 | 1,455 ms / 7,473 ms / 13,665 ms | 8,993 ms | 1,100 ms / 1,101 ms | 0.39 % | —% / 90 | 4 | see docs/infra/finops.md |
| 10k | 10,000 | 1,000 + 5 | not run yet | | | | | | | | | |
| 25k | 25,000 | 2,500 + 8 | not run yet | | | | | | | | | |
| 50k | 50,000 | 5,000 + 10 | not run yet | | | | | | | | | |
| 75k | 75,000 | 7,500 + 12 | not run yet | | | | | | | | | |
| 100k | 100,000 | 10,000 + 15 | not run yet | | | | | | | | | |
<!-- TABLE:END -->

## Cluster runs on 15.12.2026: what the numbers mean
Environment under test: the course-grant footprint (`infra/terraform/profiles/grant.tfvars`).
That is **one** apps node (2 vCPU at 50 % guaranteed share, 4 GB), which dev shares with prod, plus
one Managed PostgreSQL host (s3-c2-m8) and Valkey (hm3-c2-m8). dev runs `ZN_LLM_MODE=fake`, so
"ask" measures retrieval, the DB and the API, not Gemini.

- **Latency floor ≈ 240 ms.** The runner is a GitHub-hosted VM outside Kazakhstan, and every
  request crosses that round trip. At smoke and 1K, p50 of every read is 240–250 ms, which is the
  network. The 300 ms read threshold is tripped by the location of the load generator, not
  by the server: the server-side margin at 1K is the gap between p50 and p95 (≈ 70 ms).
- **1K holds.** 8 053 requests and 3 254/3 254 checks passed, with 0 failed requests and 0 UI
  errors. LCP p95 is 1.3 s. The HPA scaled the api from 1 to 3 running pods (CPU 78 %/70 %).
- **5K saturates the node.** 51.7 RPS, read p95 7.5 s, ask p95 9.0 s, 115 / 29 385 failed
  requests (0.39 %), 22 UI errors. The HPA wants more api, web and worker pods (api 274 %, web 100 %,
  worker 450 % of their CPU targets), but new pods stay **Pending**: the node is full and the
  cluster autoscaler's scale-up of the apps group fails ("1 in backoff after failed
  scale-up", the same event as during the dev deploy). Postgres connections rise from 17 to
  90 and stay bounded by the per-pod pools, so the DB is not the limit.
- **Why not 10K+:** with the node group unable to grow, 10K only measures the same full node
  for longer and degrades prod, which shares it. The next step is a capacity change: raise
  `apps_nodes` and the cloud's compute quota, or move dev to its own node group. Then rerun 5K → 10K
  and compare.

## Local baseline — 1K tier on one 4-vCPU machine (not the cluster)
Real runs of the same `hybrid.js` on 13.12.2026 against a production build of the stack on one
4 vCPU / 16 GB box (Next.js `next start`, uvicorn 2 workers, arq worker, Postgres 16 + pgvector,
Redis, fake LLM) — k6 and its Chromium share the same CPUs, so treat latencies as a floor check,
not as cluster capacity. `RESULT_PREFIX=local-` keeps these out of the tier table above.
Raw k6 summaries: `load-testing/results/local-1k-*.json`, `local-after-1k-*.json`.

| Run | VUs (protocol + browser) | Requests | RPS | list p50 / p95 / p99 | get notebook p95 | cited chunk p95 | ask p95 | LCP p50 / p95 | FCP p50 / p95 | Failed | UI errors |
|---|---|---|---|---|---|---|---|---|---|---|---|
| before fix | 100 + 2 | 8 619 | 17.1 | 8 / 16 / 23 ms | 18 ms | 15 ms | 41 ms | 100 / 217 ms | 88 / 380 ms | **10 (0.12 %)** | 0 |
| after fix (#88) | 100 + 2 | 8 613 | 17.0 | 10 / 30 / 57 ms | 39 ms | 27 ms | 79 ms | 96 / 233 ms | 84 / 383 ms | **0** | 0 |

The latency difference between the two runs is noise from the shared machine (the after-run
overlapped with other work on the same CPUs); both are far inside the 300 ms read SLO. The fix
is about the failures, not the latency.


| Finding | Evidence | Fix |
|---|---|---|
| Two personas looped without think time when the free notebook quota (402) hit, so one VU produced ~80 RPS of 402s | first smoke run: 15 768 iterations in 3 min from 12 VUs | every early-return path now sleeps; creators reuse their notebook |
| `locator.fill()` in k6/browser doesn't update React-controlled inputs, so no sources were created | DB showed browser notebooks with 0 sources | human-paced `type()` with delays |
| Hydration race: typing before React hydrated sent an empty email (422) | 30× `422 /v1/auth/dev-login` | `hydrated()` waits for the React fiber before typing |
| k6/browser INP 1.0–1.4 s on keyboard events | same journey in Playwright on the same Chrome: 0 interactions > 100 ms | INP recorded, not gated; LCP/FCP gated |
| Missing favicon produced a console 404 on every page | `ui_errors` counter | added `app/icon.svg` |

## Bottleneck & tuning log (fill per tier, with before/after graphs)
For each bottleneck: the tier where it appeared, Grafana panel screenshot (before), root cause
(trace id from Tempo), the fix (PR link with `Closes #`), and screenshot (after).

| Tier | Symptom (metric) | Root cause | Fix (PR) | Before → after |
|---|---|---|---|---|
| 5K (cluster, 15.12) | read p95 316 ms → 7.5 s, ask p95 1.1 s → 9.0 s, 0.39 % failed; HPA replicas Pending (`kube_pod_status_phase`), `FailedScheduling: Insufficient memory` | One 2-vCPU / 4 GB apps node at 50 % CPU share for prod + dev; the cluster autoscaler cannot add a node (scale-up fails, backoff) | Capacity, not code: dev requests cut to fit (#191) and dev deploys switched to Recreate (#195); scale-out needs a larger `apps_nodes` / quota (not done: grant budget) | 1K → 5K: RPS ×3.2 (16 → 51.7), p95 ×24 |
| 1K (local) | 10 / 8 619 requests failed with `EOF` / `connection reset by peer`, always the first request after a think time (`http_req_failed`) | uvicorn closes idle keep-alive connections after **5 s** (default); clients reuse them after 4–12 s of think time. In the cluster ingress-nginx keeps upstream connections for 60 s → the same race shows up as sporadic **502s**. Deterministic repro: 5/5 connections reused after 6 s idle dropped | `--timeout-keep-alive 75` (above ingress `upstream-keepalive-timeout: 60`, now pinned) + unit test guarding the invariant — #88 | 10 → **0** failed requests at the same load; repro 5/5 → 0/5 |

Design choices already in place that a test should confirm or refute:
- `GET /v1/notebooks` uses one aggregated query (no N+1 per notebook).
- Postgres pooling: the asyncpg pool per pod (8 + 4 overflow) feeds the Odyssey transaction pooler,
  so connections stay bounded as HPA adds pods. Watch `pg_stat_activity_count` from 25K up.
- HNSW index + `notebook_id` filter for vector search; `SET LOCAL hnsw.ef_search = 100`.
- Ingestion runs only in the arq worker, so the HTTP threads never embed documents.
- Public answer pages are SSR with `revalidate: 3600`.
