# Load-testing report — 1K → 100K users

Suite: `load-testing/` (k6 protocol VUs + k6/browser real Chromium VUs in one hybrid test).
Run a tier: `make load TIER=10k TARGET=https://dev.zannote.kz`, then
`./snapshot_infra.sh 10k && python report.py` to refresh the table below.

**Status:** the table below is filled only from real runs. The `smoke` row is from a local run
(2 cores, single machine, fake LLM). Tier rows fill in when each tier is run against
`dev.zannote.kz` on Yandex Cloud kz1.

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
| smoke | 100 | 5 (1 browser) | 0.6 | 12 ms / 17 ms / 19 ms | 41 ms | 274 ms / 492 ms | 0.00 % | — / — | — | — |
| 1k | 1,000 | 100 + 2 | not run yet | | | | | | | | | |
| 5k | 5,000 | 500 + 3 | not run yet | | | | | | | | | |
| 10k | 10,000 | 1,000 + 5 | not run yet | | | | | | | | | |
| 25k | 25,000 | 2,500 + 8 | not run yet | | | | | | | | | |
| 50k | 50,000 | 5,000 + 10 | not run yet | | | | | | | | | |
| 75k | 75,000 | 7,500 + 12 | not run yet | | | | | | | | | |
| 100k | 100,000 | 10,000 + 15 | not run yet | | | | | | | | | |
<!-- TABLE:END -->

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
| 1K (local) | 10 / 8 619 requests failed with `EOF` / `connection reset by peer`, always the first request after a think time (`http_req_failed`) | uvicorn closes idle keep-alive connections after **5 s** (default); clients reuse them after 4–12 s of think time. In the cluster ingress-nginx keeps upstream connections for 60 s → the same race shows up as sporadic **502s**. Deterministic repro: 5/5 connections reused after 6 s idle dropped | `--timeout-keep-alive 75` (above ingress `upstream-keepalive-timeout: 60`, now pinned) + unit test guarding the invariant — #88 | 10 → **0** failed requests at the same load; repro 5/5 → 0/5 |

Design choices already in place that a test should confirm or refute:
- `GET /v1/notebooks` uses one aggregated query (no N+1 per notebook).
- Postgres pooling: the asyncpg pool per pod (8 + 4 overflow) feeds the Odyssey transaction pooler,
  so connections stay bounded as HPA adds pods. Watch `pg_stat_activity_count` from 25K up.
- HNSW index + `notebook_id` filter for vector search; `SET LOCAL hnsw.ef_search = 100`.
- Ingestion runs only in the arq worker, so the HTTP threads never embed documents.
- Public answer pages are SSR with `revalidate: 3600`.
