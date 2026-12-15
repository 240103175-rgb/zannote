#!/usr/bin/env bash
# Make the running cert-manager do its HTTP-01 self-check through public resolvers (the in-cluster
# resolver answers SERVFAIL for zannote.kz). Same flag as infra/bootstrap.sh; idempotent.
set -euo pipefail
FLAG="--acme-http01-solver-nameservers=1.1.1.1:53,8.8.8.8:53"
args=$(kubectl -n cert-manager get deploy cert-manager -o jsonpath='{.spec.template.spec.containers[0].args}')
echo "current args: $args"
if grep -q -- "--acme-http01-solver-nameservers" <<<"$args"; then
  echo "flag already set"
else
  kubectl -n cert-manager patch deploy cert-manager --type json \
    -p "[{\"op\":\"add\",\"path\":\"/spec/template/spec/containers/0/args/-\",\"value\":\"$FLAG\"}]"
fi
kubectl -n cert-manager rollout status deploy/cert-manager --timeout=180s
# The self-check retries on its own; give it a minute, then show where the certificates stand.
sleep 90
kubectl get certificate -A 2>&1 || true
kubectl get challenge -A -o jsonpath='{range .items[*]}{.spec.dnsName}: {.status.state} {.status.reason}{"\n"}{end}' 2>&1 \
  | awk 'length($0) > 320 { print substr($0, 1, 90) " ... " substr($0, length($0) - 220); next } { print }' || true
