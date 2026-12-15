#!/usr/bin/env bash
# One-time cluster bootstrap after `terraform apply` (idempotent). Afterwards everything is GitOps.
set -euo pipefail
cd "$(dirname "$0")"
IP=$(terraform -chdir=terraform output -raw ingress_ip)
yc managed-kubernetes cluster get-credentials zannote --external --force

# Secrets the charts below mount. Generated here once (never in git); existing ones are kept.
ensure_secret() { # ensure_secret <namespace> <name> key=value...
  local ns=$1 name=$2; shift 2
  kubectl create namespace "$ns" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
  kubectl -n "$ns" get secret "$name" >/dev/null 2>&1 && return 0
  local args=() kv
  for kv in "$@"; do args+=("--from-literal=$kv"); done
  kubectl -n "$ns" create secret generic "$name" "${args[@]}"
}
rand() { openssl rand -hex 24; }
ensure_secret observability grafana-admin user=admin "password=$(rand)"
ensure_secret observability oncall-webhook "token=$(rand)"
# Real bot token: export ONCALL_TELEGRAM_TOKEN before the first run (else alerts only reach the AI responder).
ensure_secret observability oncall-telegram "token=${ONCALL_TELEGRAM_TOKEN:-unset}"
PG_DSN=$(yc lockbox payload get zannote-app --key ZN_DATABASE_URL | sed 's|postgresql+asyncpg://|postgresql://|')
ensure_secret observability pg-exporter-dsn "dsn=${PG_DSN}?sslmode=require"

helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo add jetstack https://charts.jetstack.io
helm repo add external-secrets https://charts.external-secrets.io
helm repo add argo https://argoproj.github.io/argo-helm
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo add grafana https://grafana.github.io/helm-charts
helm repo add open-telemetry https://open-telemetry.github.io/opentelemetry-helm-charts
helm repo update

# First: it ships the monitoring.coreos.com CRDs that ingress-nginx and others reference
# (ServiceMonitor); installing ingress-nginx before it fails with "ensure CRDs are installed first".
helm upgrade -i kube-prometheus-stack prometheus-community/kube-prometheus-stack -n observability \
  --create-namespace --version 66.3.0 -f observability/kube-prometheus-stack.values.yaml

helm upgrade -i ingress-nginx ingress-nginx/ingress-nginx -n ingress-nginx --create-namespace \
  --version 4.11.3 -f platform/ingress-nginx.values.yaml --set controller.service.loadBalancerIP="$IP"
helm upgrade -i cert-manager jetstack/cert-manager -n cert-manager --create-namespace \
  --version v1.16.2 --set crds.enabled=true \
  --set 'extraArgs={--acme-http01-solver-nameservers=1.1.1.1:53\,8.8.8.8:53}' \
  --wait  # webhook must be up before ClusterIssuers
# ^ HTTP-01 self-check via public resolvers: the in-cluster resolver answered SERVFAIL for the
#   freshly delegated .kz zone, which kept every certificate pending (issue #198).
kubectl apply -f platform/cluster-issuers.yaml
helm upgrade -i external-secrets external-secrets/external-secrets -n external-secrets --create-namespace --version 0.10.7 --wait  # webhook must be up before the ClusterSecretStore
kubectl apply -f platform/external-secrets.yaml
kubectl apply -f platform/ci-rbac.yaml   # CI may patch only the zannote Argo CD apps
helm upgrade -i argocd argo/argo-cd -n argocd --create-namespace --version 7.7.5
helm upgrade -i argo-rollouts argo/argo-rollouts -n argo-rollouts --create-namespace --version 2.38.0

# Observability (Grafana LGTM + OTel collector), exposed only at obs.<domain> behind auth
helm upgrade -i pg-exporter prometheus-community/prometheus-postgres-exporter -n observability --version 6.4.0 \
  --set config.datasourceSecret.name=pg-exporter-dsn --set config.datasourceSecret.key=dsn --set serviceMonitor.enabled=true
helm upgrade -i loki grafana/loki -n observability --version 6.21.0 -f observability/loki.values.yaml
helm upgrade -i promtail grafana/promtail -n observability --version 6.16.6 -f observability/promtail.values.yaml
helm upgrade -i tempo grafana/tempo -n observability --version 1.14.0 -f observability/tempo.values.yaml
helm upgrade -i otel-collector open-telemetry/opentelemetry-collector -n observability \
  --version 0.111.0 -f observability/otel-collector.values.yaml
kubectl apply -f observability/alerts.yaml -f observability/oncall-responder.yaml
kubectl -n observability create configmap zannote-dashboards --from-file=observability/dashboards \
  --dry-run=client -o yaml | kubectl label --local -f - grafana_dashboard=1 -o yaml | kubectl apply -f -

kubectl apply -f argocd/apps.yaml
echo "Bootstrap done. Ingress IP: $IP"
echo "Grafana admin password: kubectl -n observability get secret grafana-admin -o jsonpath='{.data.password}' | base64 -d"
kubectl -n observability get secret oncall-responder >/dev/null 2>&1 || echo "TODO: create secret observability/oncall-responder (GEMINI_API_KEY, GH_READ_TOKEN, ONCALL_*) for the AI on-call responder"
