#!/usr/bin/env bash
# Real user journey against production through the public API: register -> notebook -> add law text
# -> ask -> grounded answer with citations -> publish -> public page -> delete the account.
# Proves the live stack (Gemini embeddings + generation, worker, DB) end to end. Leaves no data:
# the throwaway account is deleted at the end. Prints ids, statuses and timings, no document text.
set -euo pipefail
API=${API_URL:-https://api.zannote.kz}; WEB=${WEB_URL:-https://zannote.kz}
EMAIL="smoke-$(date +%s)-$RANDOM@zannote.kz"; PASS="Smoke-$(openssl rand -hex 12)"
j() { curl -sS -m 60 -H "Content-Type: application/json" ${TOKEN:+-H "Authorization: Bearer $TOKEN"} "$@"; }
t0=$(date +%s%3N)
TOKEN=$(j -X POST "$API/v1/auth/register" -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"display_name\":\"CI smoke\"}" | jq -r .token)
[ -n "$TOKEN" ] && [ "$TOKEN" != null ] || { echo "register failed"; exit 1; }
echo "registered (throwaway account)"
cleanup() { j -X POST "$API/v1/me/delete" -d "{\"confirm_email\":\"$EMAIL\"}" -o /dev/null -w "account deleted: HTTP %{http_code}\n" || true; }
trap cleanup EXIT
NB=$(j -X POST "$API/v1/notebooks" -d '{"title":"CI smoke"}' | jq -r .id); echo "notebook $NB"
LAW=$(cat <<'TXT'
Статья 54. Ограничение расторжения трудового договора
1. Не допускается расторжение трудового договора по инициативе работодателя в период временной нетрудоспособности работника, а также в период пребывания работника в ежегодном оплачиваемом трудовом отпуске.
Статья 56. Расторжение трудового договора по инициативе работника
1. Работник вправе расторгнуть трудовой договор по своей инициативе, предупредив работодателя в письменной форме не менее чем за один месяц.
TXT
)
SRC=$(jq -n --arg t "$LAW" '{title:"ТК РК (выдержка)", text:$t}' | j -X POST "$API/v1/notebooks/$NB/sources/text" -d @- | jq -r .id); echo "source $SRC"
for i in $(seq 1 60); do
  row=$(j "$API/v1/notebooks/$NB/sources" | jq -c --arg id "$SRC" '.items[] | select(.id==$id) | {status, error}')
  st=$(jq -r .status <<<"$row")
  [ "$st" = ready ] && break; [ "$st" = failed ] && { echo "ingestion failed: $row"; exit 1; }; sleep 3
done
echo "source status: $st after ~$((i*3)) s"
[ "$st" = ready ] || exit 1
ANS=$(j -X POST "$API/v1/notebooks/$NB/questions" -d '{"text":"Можно ли уволить работника, пока он на больничном?"}')
echo "answer: status=$(jq -r .status <<<"$ANS") latency_ms=$(jq -r .latency_ms <<<"$ANS") sentences=$(jq '.sentences|length' <<<"$ANS") cited_sentences=$(jq '[.sentences[]|select(.citations|length>0)]|length' <<<"$ANS")"
echo "cited articles: $(jq -r '[.sentences[].citations[]? | .path] | unique | join(", ")' <<<"$ANS")"
[ "$(jq -r .status <<<"$ANS")" = ok ] || { echo "answer body: $(head -c 400 <<<"$ANS")"; exit 1; }
[ "$(jq '[.sentences[]|select(.citations|length==0)]|length' <<<"$ANS")" = 0 ] || { echo "uncited sentence"; exit 1; }
AID=$(jq -r .id <<<"$ANS")
SLUG=$(j -X POST "$API/v1/answers/$AID/publish" | jq -r '.public_slug // .slug // empty')
if [ -n "$SLUG" ]; then
  echo "public page $WEB/a/$SLUG -> $(curl -sS -o /dev/null -m 30 -w '%{http_code}' "$WEB/a/$SLUG")"
fi
echo "journey total: $(( $(date +%s%3N) - t0 )) ms"

# Built-in law library: which codes are indexed, and a real question against the full Labour Code.
echo "library: $(curl -sS -m 30 "$API/v1/library" | jq -r '[.items[] | "\(.slug)=\(if .ready then "ready(\(.chunk_count))" else "preparing" end)"] | join(" ")')"
if [ "$(curl -sS -m 30 "$API/v1/library" | jq -r '.items[] | select(.slug=="labor-code") | .ready')" = true ]; then
  NB2=$(j -X POST "$API/v1/notebooks" -d '{"title":"CI smoke library"}' | jq -r .id)
  t1=$(date +%s%3N)
  j -X POST "$API/v1/notebooks/$NB2/sources/library" -d '{"slug":"labor-code"}' -o /dev/null -w "library add: HTTP %{http_code}"
  echo " in $(( $(date +%s%3N) - t1 )) ms"
  for q in "Можно ли уволить работника, пока он на больничном?" "Сколько дней длится ежегодный оплачиваемый отпуск?" "За сколько дней работник должен предупредить об увольнении по собственному желанию?"; do
    A=$(jq -n --arg t "$q" '{text:$t}' | j -X POST "$API/v1/notebooks/$NB2/questions" -d @-)
    echo "Q: $q -> status=$(jq -r .status <<<"$A") latency_ms=$(jq -r .latency_ms <<<"$A") cited=$(jq -r '[.sentences[].citations[]? | .path] | unique | join("; ")' <<<"$A")"
  done
fi
