#!/usr/bin/env bash
# Is prod reachable, and if not, where does it stop? Read-only and never fails: every check
# prints what it sees. Used by deploy-prod (after the rollout) and the manual prod-status workflow.
# Needs a kubeconfig (scripts/ci/k8s-credentials.sh); dig, curl, openssl.
set -uo pipefail
DOMAIN="${ZN_DOMAIN:-zannote.kz}"
NS="${ZN_NAMESPACE:-zannote-prod}"
section() { printf '\n== %s\n' "$1"; }

section "DNS (public resolver 1.1.1.1)"
echo "NS $DOMAIN: $(dig +short NS "$DOMAIN" @1.1.1.1 | tr '\n' ' ')"
for h in "$DOMAIN" "app.$DOMAIN" "api.$DOMAIN"; do echo "A $h: $(dig +short A "$h" @1.1.1.1 | tr '\n' ' ')"; done

section "TLS certificates and ACME challenges ($NS)"
kubectl -n "$NS" get certificate 2>&1 || true
kubectl -n "$NS" get challenge -o jsonpath='{range .items[*]}{.spec.dnsName}: {.status.state} {.status.reason}{"\n"}{end}' 2>&1 | cut -c1-300 || true

section "ingress-nginx"
kubectl get nodes -L pool -o wide 2>&1 | cut -c1-200 || true
kubectl -n ingress-nginx get pods -o wide 2>&1 || true
kubectl -n ingress-nginx get svc -o wide 2>&1 || true
kubectl -n ingress-nginx get svc ingress-nginx-controller \
  -o jsonpath='policy={.spec.externalTrafficPolicy} healthCheckNodePort={.spec.healthCheckNodePort} lb={.status.loadBalancer.ingress[*].ip}{"\n"}{range .spec.ports[*]}{.name}: {.port} -> nodePort {.nodePort}{"\n"}{end}' 2>&1 || true
kubectl -n ingress-nginx get events --sort-by=.lastTimestamp 2>&1 | tail -10 || true
kubectl -n ingress-nginx logs deploy/ingress-nginx-controller --tail=15 2>&1 | cut -c1-300 || true

section "Requests straight to the ingress IP (bypassing DNS)"
IP=$(kubectl -n "$NS" get ingress -o jsonpath='{.items[0].status.loadBalancer.ingress[0].ip}' 2>/dev/null || true)
echo "ingress IP: ${IP:-unknown}"
[ -n "$IP" ] || exit 0
for u in "http://$DOMAIN/" "https://$DOMAIN/" "https://$DOMAIN/pricing" "https://api.$DOMAIN/healthz" "https://api.$DOMAIN/readyz"; do
  hostport="${u#*://}"; host="${hostport%%/*}"; port=443; [ "${u%%:*}" = http ] && port=80
  code=$(curl -sk -o /dev/null -m 15 -w '%{http_code}' --resolve "$host:$port:$IP" "$u" 2>/dev/null) || code="${code:-000}"
  echo "$u -> ${code} $([ "$code" = 000 ] && echo '(no answer)')"
done
for h in "$DOMAIN" "api.$DOMAIN"; do
  echo "cert $h: $(timeout 15 openssl s_client -connect "$IP:443" -servername "$h" </dev/null 2>/dev/null | openssl x509 -noout -issuer -enddate 2>/dev/null | tr '\n' ' ')"
done
exit 0
