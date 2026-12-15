#!/usr/bin/env bash
# Usage: ./run.sh <tier> <base_url>     e.g. ./run.sh 10k https://dev.zannote.kz
# Tiers 1k-10k run from one machine; 25k+ run distributed on the `loadgen` node pool via k6-operator.
set -euo pipefail
TIER=${1:-1k}; BASE=${2:-https://dev.zannote.kz}
PODS=$(python3 -c "import json;print(json.load(open('config/tiers.json'))['tiers']['$TIER']['k6_pods'])")
if [ "$PODS" -le 1 ]; then
  K6_BROWSER_HEADLESS=true k6 run -e TIER="$TIER" -e BASE_URL="$BASE" hybrid.js
else
  # A ConfigMap is flat, so hybrid.js could not import ./lib/*.js or open ./config/tiers.json from it.
  # `k6 archive` bundles the script with every import and opened file into one tar that k6 runs as is.
  ARCHIVE=$(mktemp -d)/zannote-k6.tar
  k6 archive -e TIER="$TIER" -e BASE_URL="$BASE" -O "$ARCHIVE" hybrid.js
  kubectl create namespace loadtest --dry-run=client -o yaml | kubectl apply -f -
  kubectl -n loadtest delete testrun "zannote-$TIER" --ignore-not-found
  kubectl -n loadtest create configmap k6-scripts --from-file=archive.tar="$ARCHIVE" \
    --dry-run=client -o yaml | kubectl apply -f -
  sed -e "s/__TIER__/$TIER/g" -e "s|__BASE__|$BASE|g" -e "s/__PARALLELISM__/$PODS/g" k8s/testrun.yaml | kubectl apply -f -
  echo "Distributed run started ($PODS pods). Watch: kubectl -n loadtest get testruns -w"
fi
