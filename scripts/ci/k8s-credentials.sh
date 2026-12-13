#!/usr/bin/env bash
# Writes ~/.kube/config for a Yandex Managed Kubernetes cluster from a short-lived IAM token
# (the one issued by .github/actions/yc-oidc). Replaces installing the yc CLI via `curl | bash`
# in CI, which is a supply-chain risk (Semgrep gha-curl-pipe-shell).
# Needs: YC_TOKEN, YC_CLUSTER_ID; curl, jq. Optional: YC_MKS_API (KZ region by default).
set -euo pipefail
# Managed Kubernetes API host: explicit override, else the region's endpoint list, else a guess.
if [ -z "${YC_MKS_API:-}" ]; then
  mks=$(curl -sS --max-time 10 https://api.yandexcloud.kz/endpoints 2>/dev/null \
    | jq -r '.endpoints[]? | select(.id=="managed-kubernetes") | .address' 2>/dev/null | head -1 || true)
  YC_MKS_API="https://${mks:-mks.api.yandexcloud.kz:443}"
fi
API="${YC_MKS_API%:443}"
echo "managed-kubernetes API: ${API}"
cluster=$(curl -sSf -H "Authorization: Bearer ${YC_TOKEN}" "${API}/managed-kubernetes/v1/clusters/${YC_CLUSTER_ID}")
endpoint=$(jq -r .master.endpoints.externalV4Endpoint <<<"$cluster")
ca=$(jq -r .master.masterAuth.clusterCaCertificate <<<"$cluster" | base64 -w0)
umask 077
mkdir -p "$HOME/.kube"
cat > "$HOME/.kube/config" <<EOF
apiVersion: v1
kind: Config
clusters: [{name: zannote, cluster: {server: "${endpoint}", certificate-authority-data: "${ca}"}}]
users: [{name: ci, user: {token: "${YC_TOKEN}"}}]
contexts: [{name: zannote, context: {cluster: zannote, user: ci}}]
current-context: zannote
EOF
echo "kubeconfig written for cluster ${YC_CLUSTER_ID} (${endpoint})"
