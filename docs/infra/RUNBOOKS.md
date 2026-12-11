# Runbooks — top 5 failure modes

Every alert links here (`runbook` annotation). The AI on-call responder attaches its diagnosis
to the page; these steps are what a human does next. Dashboards: `obs.zannote.kz` →
*ZanNote — RED* / *ZanNote — USE*.

## RB1 API 5xx spike
Alert: `ApiHighErrorRate`, `ApiErrorBudgetFastBurn`
1. RED dashboard → *Errors: 5xx ratio* + *Rate by route*: one route or all?
2. If it started within 15 min of a deploy (the responder lists the last deploy SHA):
   `kubectl argo rollouts abort zannote-api -n zannote-prod` (canary) or
   `kubectl argo rollouts undo zannote-api -n zannote-prod` (fully promoted). Recovery check: 5xx < 1 % for 5 min.
3. Not deploy-related: Loki `{namespace="zannote-prod"} | json | level="error"` → take `trace_id` →
   Tempo, and find the failing span (DB? Gemini? Redis?). Jump to RB4/RB5.
4. Write a postmortem if > 5 min of user impact.

## RB2 Latency SLO breach (reads p95 > 300 ms or answers p95 > 8 s)
1. USE dashboard: CPU throttling > 25 %? → raise `api.resources.limits.cpu` or HPA max.
2. HPA at max replicas? → `kubectl -n zannote-prod get hpa`; raise max, check the node pool autoscaler.
3. Tempo: slowest traces for `/v1/notebooks/{notebook_id}/questions`. If `retrieval.hybrid` dominates:
   `SELECT * FROM pg_stat_statements ORDER BY mean_exec_time DESC LIMIT 5;` and check the HNSW index is used.
4. If `external.gemini_generate` dominates: Gemini latency. Lower `ZN_RETRIEVAL_TOP_K` to 6 (shorter prompt).

## RB3 Pods crash-looping / no ready pods
Alert: `ApiDown`, `PodCrashLooping`
1. `kubectl -n zannote-prod get pods`; `kubectl -n zannote-prod logs <pod> --previous`
2. `readyz` failing → DB or Redis unreachable (`kubectl exec` → `python -c` connect test). Check the Lockbox secret version.
3. OOMKilled → raise the memory limit; look for large PDF ingestion in the worker.
4. Migration hook failed → Argo shows a PreSync failure; fix forward with a new migration (never edit an applied one).

## RB4 Third-party outage (Gemini / Polar / Telegram / adilet)
Alert: `ExternalIntegrationCircuitOpen{integration=...}`
- The app degrades by design: answers return `llm_unavailable`, ingestion jobs retry with
  backoff, the checkout button shows an error, Telegram replies go to retry.
- Check the provider status page; if > 30 min, post a banner (feature flag) and notify users in the Telegram channel.
- Breakers half-open automatically after 30–60 s; no restart needed.

## RB5 DB connection exhaustion
Alert: `PostgresConnectionsSaturated`
1. `SELECT state, count(*) FROM pg_stat_activity GROUP BY 1;` — many `idle in transaction`? → find the code path (Tempo span without commit).
2. The app pool per pod is 8 + 4; pods × 12 must stay below the Odyssey pool. If HPA scaled far out, lower `ZN_DB_POOL_SIZE` or raise the pooler size in Terraform (`pooler_config`).
3. Emergency: `kubectl -n zannote-prod scale rollout zannote-api --replicas=<n>` to shed load; the ingress rate limits protect the rest.
