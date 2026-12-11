#!/usr/bin/env bash
# One-time cluster bootstrap after `terraform apply` (idempotent). Afterwards everything is GitOps.
set -euo pipefail
cd "$(dirname "$0")"
IP=$(terraform -chdir=terraform output -raw ingress_ip)
yc managed-kubernetes cluster get-credentials zannote --external --force

helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo add jetstack https://charts.jetstack.io
helm repo add external-secrets https://charts.external-secrets.io
helm repo add argo https://argoproj.github.io/argo-helm
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo add grafana https://grafana.github.io/helm-charts
helm repo add open-telemetry https://open-telemetry.github.io/opentelemetry-helm-charts
helm repo update

helm upgrade -i ingress-nginx ingress-nginx/ingress-nginx -n ingress-nginx --create-namespace \
  --version 4.11.3 -f platform/ingress-nginx.values.yaml --set controller.service.loadBalancerIP="$IP"
helm upgrade -i cert-manager jetstack/cert-manager -n cert-manager --create-namespace \
  --version v1.16.2 --set crds.enabled=true
kubectl apply -f platform/cluster-issuers.yaml
helm upgrade -i external-secrets external-secrets/external-secrets -n external-secrets --create-namespace --version 0.10.7
kubectl apply -f platform/external-secrets.yaml
helm upgrade -i argocd argo/argo-cd -n argocd --create-namespace --version 7.7.5
helm upgrade -i argo-rollouts argo/argo-rollouts -n argo-rollouts --create-namespace --version 2.38.0

# Observability (Grafana LGTM + OTel collector), exposed only at obs.<domain> behind auth
helm upgrade -i kube-prometheus-stack prometheus-community/kube-prometheus-stack -n observability \
  --create-namespace --version 66.3.0 -f observability/kube-prometheus-stack.values.yaml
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
