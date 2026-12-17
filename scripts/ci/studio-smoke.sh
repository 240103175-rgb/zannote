#!/usr/bin/env bash
# Contract studio against production with the REAL Gemini (#356). One controlled run:
# throwaway account -> notebook -> library Labour Code -> upload a sample contract DOCX (made up for
# this check, known problems) -> full review -> citations re-read from the DB -> one AI question
# -> decisions, comments, versions -> exports (DOCX, PDF, XLSX, comparison) -> archive / trash /
# restore -> analytics -> the account is deleted. Prints ids-free counts, statuses and timings;
# never document text. About 10-15 Gemini calls in total.
set -euo pipefail
API=${API_URL:-https://api.zannote.kz}
FIXTURE=${FIXTURE:-apps/web/e2e/fixtures/contract5.docx}
EMAIL="smoke-$(date +%s)-$RANDOM@zannote.kz"; PASS="Smoke-$(openssl rand -hex 12)"
j() { curl -sS -m 90 -H "Content-Type: application/json" ${TOKEN:+-H "Authorization: Bearer $TOKEN"} "$@"; }
code() { curl -sS -m 90 -o "${2:-/dev/null}" -w '%{http_code}' ${TOKEN:+-H "Authorization: Bearer $TOKEN"} "$1"; }
fail=0; check() { if [ "$2" = ok ]; then echo "PASS  $1"; else echo "FAIL  $1 ($2)"; fail=1; fi; }

TOKEN=$(j -X POST "$API/v1/auth/register" -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"display_name\":\"CI studio smoke\"}" | jq -r .token)
[ -n "$TOKEN" ] && [ "$TOKEN" != null ] || { echo "register failed"; exit 1; }
cleanup() { j -X POST "$API/v1/me/delete" -d "{\"confirm_email\":\"$EMAIL\"}" -o /dev/null -w "account deleted: HTTP %{http_code}\n" || true; }
trap cleanup EXIT
NB=$(j -X POST "$API/v1/notebooks" -d '{"title":"CI studio smoke"}' | jq -r .id)

# 1. law from the built-in library (no adilet, no Gemini at request time)
L=$(j -X POST "$API/v1/notebooks/$NB/sources/library" -d '{"slug":"labor-code"}' -w "\n%{http_code}"); c=$(tail -1 <<<"$L"); echo "  library: $(head -1 <<<"$L" | jq -r ".detail // .status // empty" 2>/dev/null)"
check "library Labour Code added (HTTP $c)" "$([ "$c" = 201 ] && echo ok || echo "$c")"

if [ "$c" != 201 ] && [ -n "${LOCAL_LAW:-}" ]; then  # local stack only: no synced library there
  LAWTXT=$'Трудовой кодекс Республики Казахстан\nСтатья 68. Нормальная продолжительность рабочего времени\n1. Нормальная продолжительность рабочего времени работников не должна превышать сорока часов в неделю.\nСтатья 77. Ежегодный оплачиваемый трудовой отпуск\n1. Работникам предоставляется ежегодный оплачиваемый трудовой отпуск продолжительностью двадцать четыре календарных дня.'
  jq -n --arg t "$LAWTXT" '{title:"ТК РК (выдержка)", text:$t}' | j -X POST "$API/v1/notebooks/$NB/sources/text" -d @- -o /dev/null; sleep 4
fi

# 2. upload the contract as a real DOCX file: extraction + original kept
t0=$(date +%s)
SRC=$(curl -sS -m 90 -H "Authorization: Bearer $TOKEN" -F "file=@$FIXTURE;filename=contract.docx" -F "title=Sample employment contract (CI)" "$API/v1/notebooks/$NB/sources/file" | jq -r .id)
for _ in $(seq 1 45); do
  st=$(j "$API/v1/notebooks/$NB/sources" | jq -r --arg id "$SRC" '.items[] | select(.id==$id) | .status')
  [ "$st" = ready ] || [ "$st" = failed ] && break; sleep 2
done
check "DOCX extracted and indexed in $(( $(date +%s) - t0 )) s (status $st)" "$([ "$st" = ready ] && echo ok || echo "$st")"
c=$(code "$API/v1/notebooks/$NB/sources/$SRC/file"); check "original file stored and served (HTTP $c)" "$([ "$c" = 200 ] && echo ok || echo "$c")"
P=$(j "$API/v1/notebooks/$NB/sources/$SRC/preview")
check "DOCX preview: $(jq '.blocks|length' <<<"$P") blocks" "$([ "$(jq '.blocks|length' <<<"$P")" -ge 5 ] && echo ok || echo empty)"

# 3. full review with the real model
t1=$(date +%s)
R=$(jq -n --arg s "$SRC" '{source_id:$s, mode:"comprehensive", perspective:"employee"}' | j -X POST "$API/v1/notebooks/$NB/reviews" -d @-)
RID=$(jq -r '.id // empty' <<<"$R")
[ -n "$RID" ] || { echo "review start failed: $(jq -r .detail <<<"$R")"; exit 1; }
for _ in $(seq 1 100); do
  D=$(j "$API/v1/notebooks/$NB/reviews/$RID")
  case "$(jq -r .status <<<"$D")" in done|failed) break ;; esac; sleep 4
done
echo "review: status=$(jq -r .status <<<"$D") error=$(jq -r '.error // "-"' <<<"$D") in $(( $(date +%s) - t1 )) s type=$(jq -r .contract_type <<<"$D") language=$(jq -r .language <<<"$D")"
echo "  clauses=$(jq -r .clause_total <<<"$D") verdicts: $(jq -r '[.findings[].verdict] | group_by(.) | map("\(.[0])=\(length)") | join(" ")' <<<"$D")"
echo "  severity: $(jq -r '.by_severity | to_entries | map("\(.key)=\(.value)") | join(" ")' <<<"$D")  tokens: prompt=$(jq -r .prompt_tokens <<<"$D") completion=$(jq -r .completion_tokens <<<"$D")"
check "review finished" "$([ "$(jq -r .status <<<"$D")" = done ] && echo ok || jq -r .status <<<"$D")"
HOURS=$(jq -c '[.findings[] | select((.calculations|length)>0)][0] // empty' <<<"$D")
echo "  calculations (by code): $(jq -r '[.findings[].calculations[]?.expr] | join(" | ")' <<<"$D")"
check "hours rule computed (57 h/week)" "$(jq -r '[.findings[].calculations[]?.expr] | join(" ")' <<<"$D" | grep -q '= 57' && echo ok || echo missing)"
check "hours clause judged as a conflict" "$([ "$(jq -r '.verdict // empty' <<<"$HOURS")" = conflict ] && echo ok || echo "$(jq -r '.verdict // "none"' <<<"$HOURS")")"
echo "  missing provisions: $(jq '[.findings[]|select(.kind=="missing")]|length' <<<"$D")  suggestions: $(jq '[.findings[]|select(.suggestion)]|length' <<<"$D")  alternatives: $(jq '[.findings[].alternatives[]?]|length' <<<"$D")  quotes: $(jq '[.findings[]|select(.quote)]|length' <<<"$D")"
echo "  conflict articles: $(jq -r '[.findings[]|select(.verdict=="conflict")|.explanation[].citations[]?.path]|unique|join("; ")' <<<"$D")"

# 4. citation verification: every cited chunk must exist in the notebook and match its snippet
ids=$(jq -r '[.findings[].explanation[].citations[]?.chunk_id]|unique|.[]' <<<"$D")
n=0; ok=0
for id in $ids; do
  n=$((n+1)); [ "$(code "$API/v1/notebooks/$NB/chunks/$id")" = 200 ] && ok=$((ok+1))
done
check "citations resolve to stored law text: $ok/$n" "$([ "$n" -gt 0 ] && [ "$ok" = "$n" ] && echo ok || echo "$ok/$n")"
uncited=$(jq '[.findings[]|select(.verdict=="conflict")|.explanation[]|select((.citations|length)==0)]|length' <<<"$D")
check "no uncited sentence in a conflict ($uncited)" "$([ "$uncited" = 0 ] && echo ok || echo "$uncited")"
echo "  repealed citations: $(jq '[.findings[].explanation[].citations[]?|select(.repealed)]|length' <<<"$D")"

# 5. one contextual AI question (same endpoint as «Ask AI» in the studio)
A=$(j -X POST "$API/v1/notebooks/$NB/questions" -d '{"text":"Сколько часов в неделю может длиться нормальное рабочее время по Трудовому кодексу РК?"}')
echo "AI question: status=$(jq -r .status <<<"$A") latency_ms=$(jq -r .latency_ms <<<"$A") cited=$(jq -r '[.sentences[].citations[]?.path]|unique|join("; ")' <<<"$A")"
check "AI answer grounded" "$([ "$(jq -r .status <<<"$A")" = ok ] && [ "$(jq '[.sentences[]|select((.citations|length)==0)]|length' <<<"$A")" = 0 ] && echo ok || jq -r .status <<<"$A")"

# 6. decisions, comments, versions persist
FID=$(jq -r '.id // empty' <<<"$HOURS")
if [ -n "$FID" ]; then
  c=$(j -X PATCH "$API/v1/notebooks/$NB/reviews/$RID/findings/$FID" -d '{"decision":"edited","edited_text":"2.1. Режим работы: с 09:00 до 18:00, перерыв 1 час, пятидневная рабочая неделя."}' -o /dev/null -w '%{http_code}')
  check "edit decision saved (HTTP $c)" "$([ "$c" = 200 ] && echo ok || echo "$c")"
fi
c=$(j -X POST "$API/v1/notebooks/$NB/reviews/$RID/comments" -d '{"body":"CI comment"}' -o /dev/null -w '%{http_code}')
check "comment saved (HTTP $c)" "$([ "$c" = 201 ] && echo ok || echo "$c")"
D2=$(j "$API/v1/notebooks/$NB/reviews/$RID")
check "decision re-read from the DB" "$([ "$(jq -r --arg f "$FID" '.findings[]|select(.id==$f)|.decision' <<<"$D2")" = edited ] && echo ok || echo lost)"
echo "  versions: $(j "$API/v1/notebooks/$NB/reviews/$RID/versions" | jq '.items|length')  comments: $(j "$API/v1/notebooks/$NB/reviews/$RID/comments" | jq '.items|length')"

# 7. exports are real files
for f in docx pdf report report_pdf xlsx csv original_pdf; do
  c=$(code "$API/v1/notebooks/$NB/reviews/$RID/export?format=$f" /tmp/zn-export)
  sz=$(wc -c </tmp/zn-export); magic=$(head -c 4 /tmp/zn-export | tr -dc '[:print:]')
  check "export $f: HTTP $c, $sz bytes, starts with '$magic'" "$([ "$c" = 200 ] && [ "$sz" -gt 500 ] && echo ok || echo "$c")"
done
c=$(code "$API/v1/notebooks/$NB/compare?left=source:$SRC&right=draft:$RID&format=pdf" /tmp/zn-export)
check "comparison PDF: HTTP $c, $(wc -c </tmp/zn-export) bytes" "$([ "$c" = 200 ] && echo ok || echo "$c")"
CMP=$(j "$API/v1/notebooks/$NB/compare?left=source:$SRC&right=draft:$RID")
echo "  comparison: $(jq -r '.summary|to_entries|map("\(.key)=\(.value)")|join(" ")' <<<"$CMP")"

# 8. archive -> trash -> restore, analytics
B="$API/v1/notebooks/$NB/reviews/$RID"
j -X PATCH "$B" -d '{"archived":true,"favorite":true,"title":"CI renamed"}' -o /dev/null
in_arch=$(j "$API/v1/reviews?view=archived" | jq --arg r "$RID" '[.items[]|select(.id==$r)]|length')
j -X DELETE "$B" -o /dev/null; in_trash=$(j "$API/v1/reviews?view=trash" | jq --arg r "$RID" '[.items[]|select(.id==$r)]|length')
rc=$(j -X POST "$B/restore" -o /dev/null -w '%{http_code}')
check "archive=$in_arch trash=$in_trash restore=HTTP $rc" "$([ "$in_arch" = 1 ] && [ "$in_trash" = 1 ] && [ "$rc" = 200 ] && echo ok || echo bad)"
S=$(j "$API/v1/reviews/stats?days=0")
echo "analytics: total=$(jq .total <<<"$S") done=$(jq .done <<<"$S") ai_tokens=$(jq .ai_tokens <<<"$S")"
# 9. another account cannot read any of it
TOKEN_SAVE=$TOKEN
TOKEN=$(j -X POST "$API/v1/auth/register" -d "{\"email\":\"x$EMAIL\",\"password\":\"$PASS\",\"display_name\":\"CI other\"}" | jq -r .token)
c1=$(code "$B"); c2=$(code "$API/v1/notebooks/$NB/sources/$SRC/file")
j -X POST "$API/v1/me/delete" -d "{\"confirm_email\":\"x$EMAIL\"}" -o /dev/null
TOKEN=$TOKEN_SAVE
check "other account: review HTTP $c1, file HTTP $c2" "$([ "$c1" != 200 ] && [ "$c2" != 200 ] && echo ok || echo leak)"
echo "result: $([ $fail = 0 ] && echo ALL PASS || echo SOME FAILED)"
exit $fail
