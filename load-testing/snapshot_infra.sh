#!/usr/bin/env bash
# Capture infra metrics at the end of a tier run into results/<tier>-infra.json (read by report.py).
set -euo pipefail
TIER=$1; PROM=${PROM_URL:-http://localhost:9090}   # kubectl -n observability port-forward svc/kube-prometheus-stack-prometheus 9090
q() { curl -s --get "$PROM/api/v1/query" --data-urlencode "query=$1" | jq -r '.data.result[0].value[1] // "—"'; }
cat > "results/${TIER}-infra.json" <<JSON
{
  "db_cpu": "$(q 'max_over_time(yc_mdb_cpu_usage_percent[15m])')%",
  "db_connections": "$(q 'max_over_time(sum(pg_stat_activity_count)[15m:30s])')",
  "api_replicas": "$(q 'max_over_time(kube_horizontalpodautoscaler_status_current_replicas{horizontalpodautoscaler="zannote-dev-api",namespace="zannote-dev"}[15m])')",
  "cost_estimate": "${COST:-see docs/infra/finops.md}"
}
JSON
cat "results/${TIER}-infra.json"
