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
# keep the head (which host, which state) and the tail (the actual cause, after "dial tcp ...")
kubectl -n "$NS" get challenge -o jsonpath='{range .items[*]}{.spec.dnsName}: {.status.state} {.status.reason}{"\n"}{end}' 2>&1 \
  | awk 'length($0) > 320 { print substr($0, 1, 90) " ... " substr($0, length($0) - 220); next } { print }' || true
kubectl -n "$NS" get certificaterequest,order 2>&1 | head -10 || true

section "ingress-nginx"
kubectl get nodes -L pool -o wide 2>&1 | cut -c1-200 || true
kubectl -n ingress-nginx get pods -o wide 2>&1 || true
kubectl -n ingress-nginx get svc -o wide 2>&1 || true
kubectl -n ingress-nginx get svc ingress-nginx-controller \
  -o jsonpath='policy={.spec.externalTrafficPolicy} healthCheckNodePort={.spec.healthCheckNodePort} lb={.status.loadBalancer.ingress[*].ip}{"\n"}{range .spec.ports[*]}{.name}: {.port} -> nodePort {.nodePort}{"\n"}{end}' 2>&1 || true
kubectl -n ingress-nginx get events --sort-by=.lastTimestamp 2>&1 | tail -10 || true
kubectl -n ingress-nginx logs deploy/ingress-nginx-controller --tail=15 2>&1 | cut -c1-300 || true

section "Argo CD application and rollouts (read-only)"
kubectl -n argocd get application zannote-prod -o jsonpath='sync: {.status.sync.status} ({.status.sync.revision}) | health: {.status.health.status}{"\n"}op: {.status.operationState.phase} {.status.operationState.startedAt} -> {.status.operationState.finishedAt}{"\n"}message: {.status.operationState.message}{"\n"}image.tag param: {.spec.source.helm.parameters[?(@.name=="image.tag")].value}{"\n"}{range .status.conditions[*]}condition {.type}: {.message}{"\n"}{end}' 2>&1 | cut -c1-400 || true
kubectl -n argocd get application zannote-prod -o jsonpath='{range .status.resources[?(@.status!="Synced")]}out of sync: {.kind}/{.name} {.health.status}{"\n"}{end}' 2>&1 | head -15 || true
kubectl -n "$NS" get rollout -o jsonpath='{range .items[*]}{.metadata.name}: phase={.status.phase} step={.status.currentStepIndex} paused={.spec.paused} msg={.status.message}{"\n"}{end}' 2>&1 | cut -c1-300 || true
kubectl -n "$NS" get rs -o jsonpath='{range .items[*]}{.metadata.name} replicas={.status.replicas} ready={.status.readyReplicas} image={.spec.template.spec.containers[0].image}{"\n"}{end}' 2>&1 | grep -v "replicas=0 " | cut -c1-200 || true
kubectl -n "$NS" get jobs -o wide 2>&1 | tail -5 | cut -c1-200 || true

section "App pods and recent worker/api errors ($NS)"
kubectl -n "$NS" get pods -o wide 2>&1 | cut -c1-160 || true
for d in worker api; do
  echo "--- $d (errors, last 200 lines)"
  kubectl -n "$NS" logs -l app=$d --tail=200 --max-log-requests=10 2>&1 | grep -iE "error|exception|traceback|failed|circuit|refused|denied|403|429|5[0-9][0-9]" | tail -15 | cut -c1-300 || true
done
echo "--- worker: law library progress"
kubectl -n "$NS" logs -l app=worker --tail=2000 --max-log-requests=10 2>&1 | grep -E "library|source_ingested" | tail -10 | cut -c1-300 || true
echo "--- api: why answers were refused (counts only)"
echo "--- api: payment provider settings (set / empty only, never values) (#292)"
API_POD=$(kubectl -n "$NS" get pod -l app=api --field-selector=status.phase=Running -o name 2>/dev/null | head -1)
# the api is an Argo Rollout, not a Deployment, so pick one of its running pods
[ -n "$API_POD" ] && kubectl -n "$NS" exec "$API_POD" -- sh -c 'for k in ZN_POLAR_MODE ZN_POLAR_ACCESS_TOKEN ZN_POLAR_WEBHOOK_SECRET ZN_POLAR_PRODUCT_PRO ZN_POLAR_PRODUCT_TEAM; do v=$(printenv $k); if [ "$k" = ZN_POLAR_MODE ]; then echo "$k=$v"; elif [ -n "$v" ]; then echo "$k: set"; else echo "$k: EMPTY"; fi; done' 2>&1 | cut -c1-120 || true
kubectl -n "$NS" logs -l app=api --tail=2000 --max-log-requests=10 2>&1 | grep -E "checkout_|polar" | tail -8 | cut -c1-300 || true
kubectl -n "$NS" logs -l app=api --tail=2000 --max-log-requests=10 2>&1 | grep -E "answer_refused|retrieval_insufficient|llm_unavailable|llm_rejected" | tail -10 | cut -c1-300 || true

section "Inside the cluster: NodePorts on the controller's node, and its public address"
# A throwaway curl pod pinned to the node that runs ingress-nginx. If the NodePorts answer here but
# not from the internet, the cloud security group / load balancer is the problem, not Kubernetes.
CNODE=$(kubectl -n ingress-nginx get pod -l app.kubernetes.io/component=controller -o jsonpath='{.items[0].spec.nodeName}' 2>/dev/null || true)
CHOST=$(kubectl -n ingress-nginx get pod -l app.kubernetes.io/component=controller -o jsonpath='{.items[0].status.hostIP}' 2>/dev/null || true)
echo "controller node: ${CNODE:-?} (${CHOST:-?})"
PROBE_OUT=""
if [ -n "$CNODE" ] && [ -n "$CHOST" ]; then
  kubectl -n ingress-nginx delete pod zn-probe --ignore-not-found --wait=true >/dev/null 2>&1 || true
  PROBE="for u in http://$CHOST:32028/ https://$CHOST:31380/ http://$CHOST:31527/healthz http://${IP_HINT:-5.35.104.80}/; do echo \"\$u -> \$(curl -sk -o /dev/null -m 5 -w '%{http_code}' \$u)\"; done; echo \"node external ip: \$(curl -s -m 3 -H Metadata-Flavor:Google http://169.254.169.254/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip)\"; echo \"--- adilet from the cluster\"; nslookup adilet.zan.kz 2>&1 | tail -3; nslookup adilet.zan.kz 1.1.1.1 2>&1 | tail -2; curl -s -o /dev/null -m 25 -A ZanNoteBot/0.1 -w 'adilet https -> %{http_code} in %{time_total}s from %{remote_ip}\\n' https://adilet.zan.kz/rus/docs/K1500000414 || echo \"adilet curl exit \$?\"; curl -vk -s -o /dev/null -m 25 https://adilet.zan.kz/ 2>&1 | grep -iE 'subject:|issuer:|expire|SSL connection|certificate' | head -8"
  export PROBE
  overrides=$(jq -nc --arg n "$CNODE" '{spec:{nodeName:$n,restartPolicy:"Never",securityContext:{runAsNonRoot:true,runAsUser:100,seccompProfile:{type:"RuntimeDefault"}},containers:[{name:"zn-probe",image:"curlimages/curl:8.11.1",command:["sh","-c",env.PROBE],securityContext:{allowPrivilegeEscalation:false,capabilities:{drop:["ALL"]}},resources:{requests:{cpu:"10m",memory:"16Mi"},limits:{memory:"64Mi"}}}]}}')
  if kubectl -n ingress-nginx run zn-probe --image=curlimages/curl:8.11.1 --restart=Never --overrides="$overrides" >/dev/null 2>&1; then
    kubectl -n ingress-nginx wait pod/zn-probe --for=jsonpath='{.status.phase}'=Succeeded --timeout=90s >/dev/null 2>&1 || true
    PROBE_OUT=$(kubectl -n ingress-nginx logs zn-probe 2>&1)
    echo "$PROBE_OUT"
    kubectl -n ingress-nginx delete pod zn-probe --ignore-not-found --wait=false >/dev/null 2>&1 || true
  else
    echo "cannot start a probe pod: $(kubectl -n ingress-nginx auth can-i create pods 2>&1)"
  fi
fi
NODE_EXT=$(sed -n 's/^node external ip: *//p' <<<"$PROBE_OUT" | tr -d '[:space:]')
if [ -n "$NODE_EXT" ]; then
  section "From the internet straight to the node's public IP ($NODE_EXT), bypassing the load balancer"
  for u in "http://$NODE_EXT:32028/" "https://$NODE_EXT:31380/" "http://$NODE_EXT:31527/healthz" "http://$NODE_EXT/"; do
    echo "$u -> $(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$u" 2>/dev/null)"
  done
fi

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
