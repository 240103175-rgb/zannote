#!/usr/bin/env bash
# Install the pinned third-party skills from .claude/skills.lock.yaml into this repo only
# (.claude/skills/vendor/, git-ignored). Run once per machine: ./scripts/install-skills.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/.claude/skills/vendor"
CACHE="$ROOT/.claude/.skill-cache"
mkdir -p "$DEST" "$CACHE"

python3 - "$ROOT/.claude/skills.lock.yaml" > "$CACHE/plan.tsv" <<'PY'
import sys, yaml
for name, s in yaml.safe_load(open(sys.argv[1]))["sources"].items():
    for skill in s["skills"]:
        print("\t".join([name, s["repo"], s["ref"], s.get("install", "copy"), skill]))
PY

while IFS=$'\t' read -r name repo ref mode skill; do
  src="$CACHE/$name"
  [ -d "$src/.git" ] || git clone -q "$repo" "$src"
  git -C "$src" fetch -q origin && git -C "$src" checkout -q "$ref"
  if [ "$mode" = "setup" ]; then
    # gstack is installed as a whole; its README documents running ./setup after cloning.
    [ -e "$DEST/gstack" ] || cp -R "$src" "$DEST/gstack"
    echo "✓ gstack /$skill @ $ref  (run: cd $DEST/gstack && ./setup)"
    continue
  fi
  target="$DEST/$name-$(basename "$skill")"
  rm -rf "$target" && cp -R "$src/$skill" "$target"
  echo "✓ $name/$(basename "$skill") @ $ref"
done < "$CACHE/plan.tsv"
echo "Installed into $DEST"
