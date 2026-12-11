#!/usr/bin/env bash
# Zero-drift audit: D1..D5 from SKILL.md. Exit 1 on any drift.
set -uo pipefail
ROOT="$(git rev-parse --show-toplevel)"
fail=0
check() { if eval "$2" >/tmp/drift.log 2>&1; then echo "OK   $1"; else echo "FAIL $1"; tail -5 /tmp/drift.log; fail=1; fi; }

check "D1 spec == code"        "cd $ROOT/apps/api && uv run python scripts/openapi.py --check"
check "D2 client == spec"      "cd $ROOT/apps/web && npm run -s check:api"
check "D3 models == migrations" "cd $ROOT/apps/api && uv run alembic check"
check "D4 no raw fetch to API" "! grep -rnE 'fetch\\(' $ROOT/apps/web/src --include=*.ts --include=*.tsx | grep -vE 'src/lib/api/|src/app/a/\\[slug\\]/page.tsx'"
check "D5 every operation tested" "cd $ROOT && python3 - <<'PY'
import re, sys, yaml, pathlib
spec = yaml.safe_load(open('docs/specs/openapi.yaml'))
paths = {p for p in spec['paths']}
tests = ''.join(f.read_text() for f in pathlib.Path('apps/api/tests').rglob('*.py'))
tests += ''.join(f.read_text() for f in pathlib.Path('apps/web/e2e').rglob('*.ts'))
def covered(p):
    rx = re.escape(p)
    rx = re.sub(r'\\\\\{[^}]+\\\\\}', r'[^\"/]+', rx)
    return re.search(rx.replace('/v1', r'(/v1)?'), tests) or re.search(re.sub(r'\{[^}]+\}', '', p).rstrip('/').split('/')[-1], tests)
missing = [p for p in paths if not covered(p)]
print('untested:', missing) if missing else None
sys.exit(1 if missing else 0)
PY"
exit $fail
