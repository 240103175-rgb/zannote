#!/usr/bin/env bash
# Chaos game day (requirement 3.6): runs one scenario, measures it, writes the evidence report.
#
#   scripts/evidence/gameday.sh pod-kill        # prod: kill one api pod under traffic, time self-healing
#   scripts/evidence/gameday.sh gemini-outage   # dev: break Gemini, time breaker -> alert -> phone
#   DRY_RUN=1 scripts/evidence/gameday.sh ...   # print cluster-changing commands instead of running them
#
# Needs: kubectl pointed at the zannote cluster, curl, jq. Output: docs/infra/gameday/<date>-<scenario>.md
# Every number in the report is measured by this script or typed in by you (the Telegram time);
# nothing is filled in advance. Copy the facts into docs/infra/postmortem-01.md afterwards.
set -euo pipefail

SCENARIO=${1:-}
case "$SCENARIO" in pod-kill|gemini-outage) ;; *) echo "usage: $0 pod-kill|gemini-outage" >&2; exit 2;; esac

NS_PROD=${NS_PROD:-zannote-prod}; REL_PROD=${REL_PROD:-zannote-prod}
NS_DEV=${NS_DEV:-zannote-dev};    REL_DEV=${REL_DEV:-zannote-dev}
NS_OBS=${NS_OBS:-observability}
API_PROD=${API_PROD:-https://api.zannote.kz}
API_DEV=${API_DEV:-https://dev.zannote.kz/api}
AM_PORT=${AM_PORT:-19093}; PROM_PORT=${PROM_PORT:-19090}
ALERT_TIMEOUT_S=${ALERT_TIMEOUT_S:-420}
DRY_RUN=${DRY_RUN:-0}

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT_DIR="$ROOT/docs/infra/gameday"; mkdir -p "$OUT_DIR"
STAMP=$(date '+%Y-%m-%d-%H%M')
REPORT="$OUT_DIR/$STAMP-$SCENARIO.md"
WORK=$(mktemp -d); TIMELINE="$WORK/timeline"; : > "$TIMELINE"
PIDS=()

RESTORE_ON_EXIT=""   # set while the cluster is in a faulty state, so an aborted run still undoes it
cleanup() { for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null || true; done; }
on_exit() { [ -n "$RESTORE_ON_EXIT" ] && "$RESTORE_ON_EXIT"; cleanup; }
trap on_exit EXIT

for bin in kubectl curl jq; do command -v "$bin" >/dev/null || { echo "missing: $bin" >&2; exit 1; }; done

now()   { date '+%H:%M:%S'; }
epoch() { date +%s; }
event() { printf '| %s | %s |\n' "$(now)" "$1" >> "$TIMELINE"; echo "[$(now)] $1"; }
# Commands that change the cluster go through mutate(); reads always run.
mutate() { if [ "$DRY_RUN" = 1 ]; then echo "DRY_RUN: kubectl $*"; else kubectl "$@"; fi; }

port_forward() {   # namespace service local:remote
  kubectl -n "$1" port-forward "svc/$2" "$3" >/dev/null 2>&1 & PIDS+=("$!")
  sleep 3
}

ready_pods() {     # namespace release -> number of Ready api pods
  kubectl -n "$1" get pods -l "app=api,release=$2" -o json \
    | jq '[.items[] | select(.metadata.deletionTimestamp == null)
           | select(any(.status.conditions[]?; .type == "Ready" and .status == "True"))] | length'
}

alert_active() {   # alertname -> prints startsAt if active in Alertmanager
  curl -s --get "http://127.0.0.1:$AM_PORT/api/v2/alerts" --data-urlencode "filter=alertname=\"$1\"" \
    --data-urlencode "active=true" | jq -r '.[0].startsAt // empty' 2>/dev/null || true
}

prom() {           # PromQL -> first value
  curl -s --get "http://127.0.0.1:$PROM_PORT/api/v1/query" --data-urlencode "query=$1" \
    | jq -r '.data.result[0].value[1] // "—"' 2>/dev/null || echo "—"
}

wait_alert() {     # alertname t0 -> sets ALERT_AT (HH:MM:SS) and ALERT_DELAY_S
  local name=$1 t0=$2 started=""
  ALERT_AT="did not fire within ${ALERT_TIMEOUT_S}s"; ALERT_DELAY_S="—"
  while [ $(( $(epoch) - t0 )) -lt "$ALERT_TIMEOUT_S" ]; do
    started=$(alert_active "$name")
    if [ -n "$started" ]; then
      ALERT_AT=$(now); ALERT_DELAY_S=$(( $(epoch) - t0 ))
      event "Alertmanager: **$name** active (startsAt $started), $ALERT_DELAY_S s after fault"
      return 0
    fi
    sleep 5
  done
  event "Alertmanager: $name did not fire within ${ALERT_TIMEOUT_S}s"
}

ask_human() {      # question default -> answer (non-interactive runs keep the default)
  local a=""
  if [ -t 0 ]; then read -r -p "$1 " a || true; fi
  echo "${a:-$2}"
}

traffic() {        # url outfile: 5 req/s until killed; logs "epoch code" per request
  while true; do
    printf '%s %s\n' "$(epoch)" "$(curl -s -o /dev/null -m 5 -w '%{http_code}' "$1" || echo 000)" >> "$2"
    sleep 0.2
  done
}

summarize_traffic() {   # file -> sets TOTAL ERR5 FAIL ERR_PCT DOWN_S
  TOTAL=$(wc -l < "$1" | tr -d ' ')
  ERR5=$(awk '$2 ~ /^5/' "$1" | wc -l | tr -d ' ')
  FAIL=$(awk '$2 !~ /^2/' "$1" | wc -l | tr -d ' ')
  ERR_PCT=$(awk -v f="$FAIL" -v t="$TOTAL" 'BEGIN { printf "%.2f", (t ? 100*f/t : 0) }')
  # longest run of consecutive seconds with a failed request = user-visible downtime
  DOWN_S=$(awk '$2 !~ /^2/ { print $1 }' "$1" | sort -un \
    | awk 'NR == 1 { n = 1; best = 1; prev = $1; next }
           { n = ($1 == prev + 1) ? n + 1 : 1; if (n > best) best = n; prev = $1 } END { print best + 0 }')
}

collect_responder_logs() {
  kubectl -n "$NS_OBS" logs deploy/oncall-responder --since=15m > "$WORK/responder.log" 2>&1 || true
  cp "$WORK/responder.log" "$OUT_DIR/$STAMP-$SCENARIO-responder.log"
}

# --------------------------------------------------------------------------------------------
pod_kill() {
  port_forward "$NS_OBS" alertmanager-operated "$AM_PORT:9093"
  local want; want=$(ready_pods "$NS_PROD" "$REL_PROD")
  event "Start: $want ready api pod(s) in $NS_PROD"
  [ "$want" -ge 1 ] || { echo "no ready api pods in $NS_PROD" >&2; exit 1; }

  traffic "$API_PROD/v1/library" "$WORK/traffic" & PIDS+=("$!")
  event "Traffic on: GET $API_PROD/v1/library, 5 req/s (public read, not /healthz)"
  sleep 20

  local victim; victim=$(kubectl -n "$NS_PROD" get pods -l "app=api,release=$REL_PROD" \
    -o jsonpath='{.items[0].metadata.name}')
  local t0; t0=$(epoch)
  mutate -n "$NS_PROD" delete pod "$victim" --wait=false
  event "**Fault:** deleted pod $victim"

  local ready_at="not recovered within 300 s" ready_s="—"
  while [ $(( $(epoch) - t0 )) -lt 300 ]; do
    sleep 2
    if [ "$(ready_pods "$NS_PROD" "$REL_PROD")" -ge "$want" ] && [ $(( $(epoch) - t0 )) -gt 5 ]; then
      ready_s=$(( $(epoch) - t0 )); ready_at=$(now)
      event "Self-healed: $want ready api pod(s) again after $ready_s s"; break
    fi
  done

  # ApiDown fires only if no pod is ready for > 1 min; check, don't wait for it
  local am; am=$(alert_active ApiDown)
  [ -n "$am" ] && event "ApiDown active (startsAt $am)" || event "ApiDown not active"
  sleep 30; cleanup; PIDS=()
  summarize_traffic "$WORK/traffic"
  event "Traffic off: $TOTAL requests, $FAIL non-2xx ($ERR5 × 5xx), error $ERR_PCT %, longest outage $DOWN_S s"
  kubectl -n "$NS_PROD" get pods -l "app=api,release=$REL_PROD" -o wide > "$WORK/pods.txt" 2>&1 || true

  local verdict="PASS"
  awk -v p="$ERR_PCT" 'BEGIN { exit !(p >= 1) }' && verdict="FAIL (5xx/errors ≥ 1 %)"
  local note=""
  [ "$want" -lt 2 ] && note="Only $want replica: deleting it leaves no pod to serve traffic until the new one is Ready. The PDB does not help here (a PDB limits evictions, not \`kubectl delete\`)."

  cat > "$REPORT" <<MD
# Game day $STAMP — kill an api pod in prod under traffic

| | |
|---|---|
| Expected | traffic keeps flowing; new pod Ready < 60 s; errors < 1 % |
| Ready api pods before | $want |
| Time to self-heal | **$ready_s s** (Ready at $ready_at) |
| Requests during test | $TOTAL |
| Failed (non-2xx) / 5xx | $FAIL / $ERR5 (**$ERR_PCT %**) |
| Longest user-visible outage | $DOWN_S s |
| Verdict | **$verdict** |

$note

## Timeline (Asia/Almaty)
| Time | Event |
|---|---|
$(cat "$TIMELINE")

## Pods after
\`\`\`
$(cat "$WORK/pods.txt")
\`\`\`

## Screenshots to add
- Grafana RED dashboard for this window (obs.zannote.kz → zannote-red)
MD
}

# --------------------------------------------------------------------------------------------
gemini_outage() {
  port_forward "$NS_OBS" alertmanager-operated "$AM_PORT:9093"
  port_forward "$NS_OBS" kube-prometheus-stack-prometheus "$PROM_PORT:9090"
  deploy="deploy/$REL_DEV-api"   # global: the EXIT trap may need it
  saved=$(kubectl -n argocd get application "$REL_DEV" -o json | jq -c '.spec.syncPolicy.automated // null')

  restore() {
    mutate -n "$NS_DEV" set env "$deploy" ZN_LLM_MODE- ZN_GEMINI_BASE_URL- ZN_GEMINI_API_KEY- || true
    if [ "$saved" != "null" ]; then
      mutate -n argocd patch application "$REL_DEV" --type merge -p "{\"spec\":{\"syncPolicy\":{\"automated\":$saved}}}" || true
    fi
    event "Restore: env overrides removed, Argo CD auto-sync back on"
    RESTORE_ON_EXIT=""
  }
  RESTORE_ON_EXIT=restore

  # Argo CD selfHeal would undo the fault within minutes; pause it for the drill only.
  mutate -n argocd patch application "$REL_DEV" --type merge -p '{"spec":{"syncPolicy":{"automated":null}}}'
  event "Argo CD auto-sync paused for $REL_DEV"
  local t0; t0=$(epoch)
  mutate -n "$NS_DEV" set env "$deploy" ZN_LLM_MODE=gemini \
    ZN_GEMINI_BASE_URL=http://127.0.0.1:9/v1beta ZN_GEMINI_API_KEY=gameday-invalid
  event "**Fault:** dev api now calls Gemini at an address that refuses connections"
  [ "$DRY_RUN" = 1 ] || kubectl -n "$NS_DEV" rollout status "$deploy" --timeout=180s
  event "dev api rolled out with the fault"

  # Real user traffic: sign in, notebook, source, questions (the breaker needs ≥ 5 failures)
  local tok nb codes="" statuses=""
  tok=$(curl -s -X POST "$API_DEV/v1/auth/dev-login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"gameday-$STAMP@load.zannote.kz\",\"display_name\":\"game day\"}" | jq -r .token)
  nb=$(curl -s -X POST "$API_DEV/v1/notebooks" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' \
    -d '{"title":"game day"}' | jq -r .id)
  curl -s -o /dev/null -X POST "$API_DEV/v1/notebooks/$nb/sources/text" -H "Authorization: Bearer $tok" \
    -H 'Content-Type: application/json' \
    -d '{"title":"ТК (game day)","text":"Статья 54. Не допускается расторжение трудового договора по инициативе работодателя в период временной нетрудоспособности работника."}'
  for i in $(seq 1 8); do
    local r; r=$(curl -s -m 60 -w '\n%{http_code}' -X POST "$API_DEV/v1/notebooks/$nb/questions" \
      -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' \
      -d '{"text":"Можно ли уволить работника на больничном?"}')
    codes+="$(tail -n1 <<<"$r") "; statuses+="$(sed '$d' <<<"$r" | jq -r '.status // .detail // "?"' 2>/dev/null) "
    sleep 3
  done
  event "8 questions sent: HTTP [$codes], answer status [$statuses]"
  event "zn_circuit_open{integration=\"gemini_generate\"} = $(prom 'max(zn_circuit_open{integration="gemini_generate"})')"

  # keep asking every 10 s so the breaker stays open for the alert's `for:` window
  ( while true; do curl -s -o /dev/null -m 60 -X POST "$API_DEV/v1/notebooks/$nb/questions" \
      -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' \
      -d '{"text":"Сколько дней отпуска положено?"}' || true; sleep 10; done ) & PIDS+=("$!")
  wait_alert ExternalIntegrationCircuitOpen "$t0"
  local tg; tg=$(ask_human "Время, когда алерт пришёл в Telegram (ЧЧ:ММ:СС, Enter = пропустить):" "впишите из Telegram")
  local ai; ai=$(ask_human "AI on-call назвал Gemini причиной? (да/нет):" "впишите")
  event "Phone: Telegram alert received at $tg; AI responder named Gemini as root cause: $ai"
  collect_responder_logs

  restore
  [ "$DRY_RUN" = 1 ] || kubectl -n "$NS_DEV" rollout status "$deploy" --timeout=180s
  event "Recovered: dev api back to normal config after $(( $(epoch) - t0 )) s from fault"

  local five; five=$(tr ' ' '\n' <<<"$codes" | grep -c '^5' || true)
  cat > "$REPORT" <<MD
# Game day $STAMP — Gemini outage (dev)

| | |
|---|---|
| Expected | breaker opens; answers degrade to \`llm_unavailable\` (no 5xx storm); phone page < 2 min; AI names Gemini |
| HTTP codes of 8 questions | $codes(5xx: $five) |
| Answer statuses | $statuses |
| Alert \`ExternalIntegrationCircuitOpen\` active | $ALERT_AT (**$ALERT_DELAY_S s** after the fault) |
| Telegram received (phone) | $tg |
| AI on-call named Gemini | $ai |

## Timeline (Asia/Almaty)
| Time | Event |
|---|---|
$(cat "$TIMELINE")

Responder log for the window: \`$(basename "$OUT_DIR/$STAMP-$SCENARIO-responder.log")\`

## Screenshots to add
- Telegram: the raw page and the AI evidence packet
- Grafana: \`zn_circuit_open\` and the RED dashboard for this window
MD
}

case "$SCENARIO" in
  pod-kill) pod_kill ;;
  gemini-outage) gemini_outage ;;
esac
echo; echo "Report: ${REPORT#"$ROOT"/}"
