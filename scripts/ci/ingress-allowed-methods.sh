#!/usr/bin/env bash
# #324: let the API's REST verbs (PUT/PATCH/DELETE) through the OWASP CRS on the running
# ingress-nginx controller. Same line as infra/platform/ingress-nginx.values.yaml (bootstrap).
# Idempotent: adds CRS rule 900200 to the controller's global modsecurity-snippet once; the
# controller reloads nginx on ConfigMap change. Prints only rule text and HTTP status codes.
set -euo pipefail
NS=ingress-nginx
CM=ingress-nginx-controller
LINE="SecAction \"id:900200,phase:1,nolog,pass,t:none,setvar:'tx.allowed_methods=GET HEAD POST OPTIONS PUT PATCH DELETE'\""

probe() {
  for m in DELETE PATCH; do
    curl -s -o /dev/null -w "$m %{http_code} %{content_type}\n" -X "$m" \
      -H "Origin: https://zannote.kz" "https://api.zannote.kz/v1/notebooks/00000000-0000-0000-0000-000000000000" || true
  done
}

echo "before:"; probe
current=$(kubectl -n "$NS" get configmap "$CM" -o jsonpath='{.data.modsecurity-snippet}')
echo "current snippet:"; echo "$current"
if grep -q "id:900200" <<<"$current"; then
  echo "rule 900200 already present"
else
  new=$(printf '%s\n%s\n' "$current" "$LINE")
  kubectl -n "$NS" patch configmap "$CM" --type merge -p "$(jq -n --arg s "$new" '{data: {"modsecurity-snippet": $s}}')"
  echo "patched; waiting for the controller to reload"
fi
for i in $(seq 1 12); do
  sleep 10
  out=$(probe)
  echo "$out"
  if ! grep -q " 403 " <<<"$out"; then echo "DELETE/PATCH reach the API"; exit 0; fi
done
echo "still 403 after 2 minutes" >&2
kubectl -n "$NS" logs deploy/ingress-nginx-controller --since=5m 2>/dev/null | grep -o 'ModSecurity: Access denied[^"]*\[id "[0-9]*"\]' | sort | uniq -c | head || true
exit 1
