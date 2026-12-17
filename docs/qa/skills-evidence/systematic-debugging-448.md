# systematic-debugging: logs without trace_id (#448)

| | |
|---|---|
| Skill | `systematic-debugging`, obra/superpowers @22f0b46, installed by `scripts/install-skills.sh` |
| Date | 17 Dec 2026 |
| Problem | Grafana showed real request traces in Tempo, but Loki had no log line with a `trace_id` for normal traffic |
| Issue / PR | #448 |

## Phase 1: root cause investigation (no fix before this)
- **Reproduce:** two read-only platform-evidence runs (50095994748, 50097572783).
  - Tempo held the trace `1d2efa7c…` for `GET /v1/library`: 7 spans, including `SELECT` and `connect`.
  - Loki had 1194 lines from zannote-prod in 30 min. **0** of them contained `trace_id`.
  - One api line sampled from Loki was not JSON.
- **Check the data flow.**
  - `app/core/telemetry.py` adds `trace_id`/`span_id` to every structlog event, so the processor is not the problem.
  - `grep log.info app/` shows structlog events only in `qa.py`, `review.py`, `library.py`, `retention.py`, and `log.error` in `main.py` for unhandled errors.
  - Per-request lines come only from uvicorn's access logger, which is plain text and has no trace context.
- **Root cause:** there is no per-request structured log, so correlation exists only for rare business events. The Gemini budget is spent, so there are no answers on prod, hence 0 lines.

## Phase 2: pattern analysis
`unhandled_errors` in `main.py` already logs with `trace_id`, and `red_metrics` already sees method, route template, status and duration for every request. The working pattern is to log where the metric is recorded.

## Phase 3: hypothesis and minimal test
- **Hypothesis:** one `http_request` event in `red_metrics` gives every traced request a Loki line with its `trace_id`.
- **Test first:** `tests/unit/test_request_log.py`.
  - It failed before the change: `AssertionError: []`, no `http_request` event.
  - It passes after.
- **What the test also checks:** the raw path (`secret-id`) never appears, only the route template, and `/healthz` is not logged.

## Phase 4: implementation
- **Fix:** `red_metrics` logs `http_request` with method, route, status, duration_ms and trace_id. `/healthz`, `/readyz` and `/metrics` are skipped.
- **Verification:** `ruff`, `mypy --strict app` and 246 API tests pass locally.
- **Live check:** after deploy, the next platform-evidence run should show Loki lines carrying the same `trace_id` as a Tempo trace. The result is recorded in the audit, not assumed here.

## Finding the skill changed
Without the skill the obvious "fix" was to change the evidence script's Loki query (symptom). Phase 1 showed the query was right and the app never wrote the line.
