#!/usr/bin/env bash
# #324/#326: let the API's REST verbs (PUT/PATCH/DELETE) through the OWASP CRS on the running
# ingress-nginx controller. Same line as infra/platform/ingress-nginx.values.yaml (bootstrap).
# Idempotent. The snippet must not contain single quotes: the controller embeds it as
# modsecurity_rules '...'; so the 900200 SecAction (setvar:'...') from #325 broke the reload.
# Prints only rule text, nginx config errors and HTTP status codes.
set -euo pipefail
NS=ingress-nginx
CM=ingress-nginx-controller
LINE="SecRuleRemoveById 911100"

probe() {
  for m in DELETE PATCH; do
    curl -s -o /dev/null -w "$m %{http_code} %{content_type}\n" -X "$m" \
      -H "Origin: https://zannote.kz" "https://api.zannote.kz/v1/notebooks/00000000-0000-0000-0000-000000000000" || true
  done
}

diagnose() {
  echo "configmap flags:"
  kubectl -n "$NS" get configmap "$CM" -o json \
    | jq -r '.data | {"enable-modsecurity", "enable-owasp-modsecurity-crs", "allow-snippet-annotations", "annotations-risk-level"}' || true
  pod=$(kubectl -n "$NS" get pods -l app.kubernetes.io/component=controller -o jsonpath='{.items[0].metadata.name}')
  echo "controller reload errors (last 30m):"
  kubectl -n "$NS" logs "$pod" --since=30m 2>/dev/null \
    | grep -E 'emerg|Error reloading|unexpected|invalid|Rules error|failed' | cut -c1-300 | sort | uniq -c | tail -20 || true
  echo "modsecurity lines in the running nginx.conf:"
  kubectl -n "$NS" exec "$pod" -- grep -n -E 'modsecurity|SecRule|SecAction' /etc/nginx/nginx.conf 2>/dev/null | head -40 || true
  echo "rules that denied requests (last 10m):"
  kubectl -n "$NS" logs "$pod" --since=10m 2>/dev/null \
    | grep -o 'ModSecurity: Access denied[^[]*\|\[id "[0-9]*"\]' | sort | uniq -c | head -20 || true
}

echo "before:"; probe
current=$(kubectl -n "$NS" get configmap "$CM" -o jsonpath='{.data.modsecurity-snippet}')
echo "current snippet:"; echo "$current"
# drop the quoted 900200 line (and its comments from #325), keep everything else, add LINE once
new=$(grep -v -e 'id:900200' -e '^ *# #324' -e '^ *# as "method not allowed"' -e '^ *# which this global snippet' <<<"$current" || true)
grep -qx "$LINE" <<<"$new" || new=$(printf '%s\n%s\n' "$new" "$LINE")
if [ "$new" != "$current" ]; then
  kubectl -n "$NS" patch configmap "$CM" --type merge -p "$(jq -n --arg s "$new" '{data: {"modsecurity-snippet": $s}}')"
  echo "patched; new snippet:"; echo "$new"
else
  echo "snippet already correct"
fi
for i in $(seq 1 12); do
  sleep 10
  out=$(probe)
  echo "$out"
  if ! grep -q " 403 " <<<"$out"; then echo "DELETE/PATCH reach the API"; diagnose; exit 0; fi
done
echo "still 403 after 2 minutes" >&2
diagnose
exit 1
