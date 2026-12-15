#!/usr/bin/env bash
# Run the progressive tiers one after another and rebuild the REPORT.md table after each.
#
#   ./load_all.sh                          # 10k 25k 50k 75k 100k against dev.zannote.kz
#   ./load_all.sh 1k 5k 10k                # chosen tiers
#   STOP_ERR=10 ./load_all.sh              # stop climbing once error % exceeds this (default 10)
#   FORCE=1 ./load_all.sh                  # run every tier even past the breaking point
#
# Before 10k+: the loadgen pool must exist and apps must be allowed to grow, e.g. in
# infra/terraform/profiles/grant.tfvars set loadgen_nodes_max = 3 and apps_nodes.max = 4, apply,
# and set them back right after (docs/infra/finops.md: the window costs money from the grant).
# A tier that fails is still a result: it is the breaking point the report must show.
set -euo pipefail
cd "$(dirname "$0")"

BASE=${BASE_URL:-https://dev.zannote.kz}
STOP_ERR=${STOP_ERR:-10}; FORCE=${FORCE:-0}
TIERS=("$@"); [ ${#TIERS[@]} -gt 0 ] || TIERS=(10k 25k 50k 75k 100k)
PROM_PORT=9090; export PROM_URL="http://localhost:$PROM_PORT"

for bin in k6 kubectl jq python3 helm; do command -v "$bin" >/dev/null || { echo "missing: $bin" >&2; exit 1; }; done

kubectl -n observability port-forward svc/kube-prometheus-stack-prometheus "$PROM_PORT:9090" >/dev/null 2>&1 &
PF=$!; trap 'kill $PF 2>/dev/null || true' EXIT; sleep 3

need_operator() {
  kubectl get crd testruns.k6.io >/dev/null 2>&1 && return
  echo "Installing k6-operator (once)…"
  helm repo add grafana https://grafana.github.io/helm-charts >/dev/null 2>&1 || true
  helm repo update grafana >/dev/null
  helm upgrade --install k6-operator grafana/k6-operator -n k6-operator-system --create-namespace --wait
}

latest_err_pct() {   # tier -> error % of its newest result file
  local f; f=$(ls -t "results/$1"-*.json 2>/dev/null | grep -v infra | head -1)
  [ -n "$f" ] && jq -r '((.metrics.http_req_failed.values.rate // 0) * 100) | floor' "$f" || echo 0
}

for TIER in "${TIERS[@]}"; do
  PODS=$(jq -r ".tiers[\"$TIER\"].k6_pods" config/tiers.json)
  echo "=== $TIER ($PODS k6 pod(s)) → $BASE ==="
  START=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  if [ "$PODS" -le 1 ]; then
    bash run.sh "$TIER" "$BASE" || echo "k6 exit $? (thresholds crossed: that is a finding)"
  else
    need_operator
    bash run.sh "$TIER" "$BASE"
    # wait for the TestRun to finish (ramp + hold + browser teardown), up to 45 min
    for _ in $(seq 1 270); do
      STAGE=$(kubectl -n loadtest get testrun "zannote-$TIER" -o jsonpath='{.status.stage}' 2>/dev/null || true)
      [ "$STAGE" = finished ] || [ "$STAGE" = error ] && break
      sleep 10
    done
    echo "TestRun stage: ${STAGE:-unknown}"
    python3 prom_summary.py "$TIER" --start "$START" --end "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  fi
  PROM_URL=$PROM_URL bash snapshot_infra.sh "$TIER" || true
  python3 report.py >/dev/null && echo "REPORT.md updated"

  ERR=$(latest_err_pct "$TIER")
  echo "$TIER error rate: ${ERR} %"
  if [ "$ERR" -gt "$STOP_ERR" ] && [ "$FORCE" != 1 ]; then
    echo "Breaking point: $TIER (errors ${ERR} % > ${STOP_ERR} %). Higher tiers skipped; write it up in"
    echo "docs/load-testing/REPORT.md → Bottleneck & tuning log. FORCE=1 to run them anyway."
    break
  fi
done
echo "Done. Add Grafana screenshots (RED + USE for each tier window) to docs/load-testing/."
