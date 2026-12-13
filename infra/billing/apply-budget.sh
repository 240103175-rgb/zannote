#!/usr/bin/env bash
# Billing budget as code (zero ClickOps). The Yandex Terraform provider has no budget resource
# (only yandex_billing_cloud_binding), so the budget is declared in budget.json and applied
# idempotently through the Billing REST API: create if missing, otherwise leave it as is
# (budgets cannot be edited in place via the API, so a changed amount = delete + create, done here).
#
#   YC_TOKEN=<iam token> BILLING_ACCOUNT_ID=<id> NOTIFY_USER_IDS=<id1,id2> ./apply-budget.sh [--dry-run]
# In CI the IAM token comes from GitHub OIDC (.github/actions/yc-oidc), never a static key.
set -euo pipefail
cd "$(dirname "$0")"
API=${BILLING_API:-https://billing.api.cloud.yandex.net/billing/v1}
: "${BILLING_ACCOUNT_ID:?set BILLING_ACCOUNT_ID}"
: "${NOTIFY_USER_IDS:?set NOTIFY_USER_IDS (comma-separated Yandex user account ids)}"
DRY=${1:-}

desired=$(jq --arg acc "$BILLING_ACCOUNT_ID" --arg ids "$NOTIFY_USER_IDS" '
  .billingAccountId = $acc
  | .costBudget.notificationUserAccountIds = ($ids | split(","))' budget.json)

if [ "$DRY" = "--dry-run" ]; then echo "$desired"; exit 0; fi
: "${YC_TOKEN:?set YC_TOKEN}"
auth=(-H "Authorization: Bearer $YC_TOKEN" -H "Content-Type: application/json")
name=$(jq -r .name budget.json)
want=$(jq -r .costBudget.amount budget.json)

existing=$(curl -sSf "${auth[@]}" "$API/budgets?billingAccountId=$BILLING_ACCOUNT_ID" \
  | jq -c --arg n "$name" '[.budgets[]? | select(.name == $n)][0] // empty')
if [ -n "$existing" ]; then
  have=$(jq -r '.costBudget.amount // empty' <<<"$existing")
  if [ "$have" = "$want" ]; then echo "budget '$name' up to date ($want)"; exit 0; fi
  echo "budget '$name' amount $have -> $want: recreating"
  curl -sSf -X DELETE "${auth[@]}" "$API/budgets/$(jq -r .id <<<"$existing")" >/dev/null
fi
curl -sSf -X POST "${auth[@]}" "$API/budgets" -d "$desired" | jq '{id: .metadata.budgetId, done}'
echo "budget '$name' created: $want KZT/month, alerts at 50/80/100 %"
