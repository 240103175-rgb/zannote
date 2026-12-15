#!/usr/bin/env bash
# After a human rotates a key in Lockbox (`yc lockbox secret add-version`), pull it into the
# cluster now (ESO otherwise refreshes every 15m) and restart the pods that read it via envFrom.
# Prints key NAMES only — never values.
set -euo pipefail
NS="${NS:-zannote-prod}"
REL="${NS}"
ES="${REL}-secrets"
before=$(kubectl -n "$NS" get externalsecret "$ES" -o jsonpath='{.status.refreshTime}')
kubectl -n "$NS" annotate externalsecret "$ES" "force-sync=$(date +%s)" --overwrite
for _ in $(seq 1 30); do
  now=$(kubectl -n "$NS" get externalsecret "$ES" -o jsonpath='{.status.refreshTime}')
  [ "$now" != "$before" ] && break
  sleep 4
done
kubectl -n "$NS" get externalsecret "$ES" \
  -o jsonpath='{.status.refreshTime} {range .status.conditions[*]}{.type}={.status} {.reason}{end}{"\n"}'
echo "keys in secret:"
kubectl -n "$NS" get secret "$ES" -o go-template='{{range $k, $v := .data}}{{$k}}{{"\n"}}{{end}}'

kubectl -n "$NS" rollout restart "deploy/${REL}-worker"
if kubectl -n "$NS" get rollout "${REL}-api" >/dev/null 2>&1; then
  kubectl -n "$NS" patch rollout "${REL}-api" --type merge \
    -p "{\"spec\":{\"restartAt\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}}"
else
  kubectl -n "$NS" rollout restart "deploy/${REL}-api"
fi
kubectl -n "$NS" rollout status "deploy/${REL}-worker" --timeout=240s
sleep 60
kubectl -n "$NS" get pods -o wide
