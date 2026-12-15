#!/usr/bin/env bash
# Backup & restore drill (requirement 3.6): point-in-time restore of prod Postgres into a NEW
# cluster, verify it, measure RTO and RPO, append the result to docs/infra/backup-restore-drill.md.
#
#   scripts/evidence/restore_drill.sh            # full drill (restore takes ~15–40 min)
#   KEEP=1 scripts/evidence/restore_drill.sh     # keep the restored cluster (it costs money; delete it later)
#
# Needs: yc (logged in, folder of the zannote cloud), kubectl (zannote cluster), jq.
# Prod is only read: counts and newest timestamps are taken through the running api pod, which
# already holds the DB URL, so no password ever appears on a command line or in this repo.
set -euo pipefail

SRC_NAME=${SRC_NAME:-zannote-pg}
NS=${NS:-zannote-prod}; API=${API:-deploy/zannote-prod-api}
PRESET=${PRESET:-s3-c2-m8}; DISK_GB=${DISK_GB:-20}
WHO=${WHO:-$(git config user.name 2>/dev/null || whoami)}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
DOC="$ROOT/docs/infra/backup-restore-drill.md"
STAMP=$(date -u +%Y%m%d%H%M); NEW_NAME="zannote-pg-restore-$STAMP"

for bin in yc kubectl jq; do command -v "$bin" >/dev/null || { echo "missing: $bin" >&2; exit 1; }; done

# Facts about a database, read with the app's own driver inside the api pod. Arg: host override.
read -r -d '' PROBE <<'PY' || true
import asyncio, json, os, re, sys
import asyncpg
url = os.environ["ZN_DATABASE_URL"].replace("postgresql+asyncpg", "postgresql")
if len(sys.argv) > 1 and sys.argv[1]:
    url = re.sub(r"@[^:/]+", "@" + sys.argv[1], url)
async def main():
    c = await asyncpg.connect(url, ssl="require", timeout=20)
    out = {}
    for t in ("app_user", "notebook", "source", "chunk", "question", "answer"):
        try:
            out[t] = await c.fetchval(f"SELECT count(*) FROM {t}")
        except Exception as e:
            out[t] = f"error: {type(e).__name__}"
    newest = await c.fetchval("SELECT max(created_at) FROM question")
    out["newest_question"] = newest.isoformat() if newest else None
    out["pgvector"] = await c.fetchval("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
    await c.close()
    print(json.dumps(out))
asyncio.run(main())
PY
probe() { kubectl -n "$NS" exec -i "$API" -- python - "${1:-}" <<<"$PROBE"; }

echo "== 1. Prod facts at T0"
SRC_ID=$(yc managed-postgresql cluster list --format json | jq -r ".[] | select(.name == \"$SRC_NAME\") | .id")
[ -n "$SRC_ID" ] || { echo "cluster $SRC_NAME not found in this folder" >&2; exit 1; }
T0=$(date -u +%Y-%m-%dT%H:%M:%SZ)
PROD=$(probe "")
echo "T0=$T0 prod: $PROD"

echo "== 2. Latest backup of $SRC_NAME"
BACKUP=$(yc managed-postgresql backup list --format json \
  | jq -r "[.[] | select(.source_cluster_id == \"$SRC_ID\")] | sort_by(.created_at) | last | .id")
[ -n "$BACKUP" ] && [ "$BACKUP" != null ] || { echo "no backups found" >&2; exit 1; }
echo "backup: $BACKUP"
sleep 60   # PITR target must be in the past and covered by WAL

echo "== 3. Restore to $NEW_NAME at T0 (blocks until the cluster is running)"
SUBNET=$(yc vpc subnet get zannote-kz1-a --format json | jq -r .id)
SG=$(yc vpc security-group get zannote-data --format json | jq -r .id)
R_START=$(date +%s)
yc managed-postgresql cluster restore --backup-id "$BACKUP" --time "$T0" --name "$NEW_NAME" \
  --environment PRODUCTION --network-name zannote --security-group-ids "$SG" \
  --host "zone-id=kz1-a,subnet-id=$SUBNET" --resource-preset "$PRESET" \
  --disk-size "$DISK_GB" --disk-type network-ssd >/dev/null
NEW_ID=$(yc managed-postgresql cluster get "$NEW_NAME" --format json | jq -r .id)
echo "restored cluster id: $NEW_ID"

echo "== 4. Verify the restored copy"
REST=""
for _ in $(seq 1 30); do REST=$(probe "c-$NEW_ID.rw.mdb.yandexcloud.kz" 2>/dev/null) && break; sleep 20; done
[ -n "$REST" ] || { echo "could not query the restored cluster" >&2; exit 1; }
R_END=$(date +%s); RTO_MIN=$(( (R_END - R_START + 59) / 60 ))
echo "restored: $REST"

same=$(jq -n --argjson a "$PROD" --argjson b "$REST" \
  '[ "app_user","notebook","source","chunk","question","answer" ] | map(select($a[.] != $b[.])) | join(", ")')
same=${same//\"/}
P_NEW=$(jq -r .newest_question <<<"$PROD"); R_NEW=$(jq -r .newest_question <<<"$REST")
if [ "$P_NEW" = "$R_NEW" ]; then RPO="0 (newest row at T0 present)"; else RPO="newest prod row $P_NEW, restored $R_NEW"; fi
ROWS=$([ -z "$same" ] && echo "all 6 tables match" || echo "differ: $same (writes after T0 are expected)")
VEC=$(jq -r .pgvector <<<"$REST")

echo "== 5. Record"
python3 - "$DOC" <<PY
import sys
p = sys.argv[1]; s = open(p, encoding="utf-8").read()
row = "| $(date '+%Y-%m-%d %H:%M') | $WHO | $BACKUP (PITR to $T0) | ${RTO_MIN} min | $RPO | counts: $ROWS; pgvector $VEC | — | auto: scripts/evidence/restore_drill.sh |"
empty = "| | | | | | | | |"
s = s.replace(empty, row, 1) if empty in s else s.rstrip("\n") + "\n" + row + "\n"
open(p, "w", encoding="utf-8").write(s)
PY
cat >> "$DOC" <<MD

### Drill $STAMP — raw facts
- Prod at T0 ($T0): \`$PROD\`
- Restored \`$NEW_NAME\`: \`$REST\`
- Restore started → verified: ${RTO_MIN} min
MD
echo "Appended to docs/infra/backup-restore-drill.md"

if [ "${KEEP:-0}" != 1 ]; then
  echo "== 6. Delete the restored cluster (cost)"
  yc managed-postgresql cluster update "$NEW_NAME" --deletion-protection=false >/dev/null 2>&1 || true
  yc managed-postgresql cluster delete "$NEW_NAME"
else
  echo "KEEP=1: remember to delete $NEW_NAME"
fi
