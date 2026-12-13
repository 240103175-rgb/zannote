#!/usr/bin/env bash
# Run the whole ZanNote stack on macOS WITHOUT Docker (Homebrew Postgres+pgvector, Redis, uv, Node).
#   ./scripts/dev-local.sh          # first run installs everything, then: http://localhost:3000
# Test mode: fake LLM, fake payments (test card 4242 4242 4242 4242), password + dev login.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
PG_PORT=${PG_PORT:-5433}            # not 5432, so it never clashes with a Postgres you already run
DATA="$ROOT/.local/pgdata"
export PATH="/opt/homebrew/opt/postgresql@18/bin:/opt/homebrew/bin:$PATH" LC_ALL=en_US.UTF-8

command -v brew >/dev/null || { echo "Install Homebrew first: https://brew.sh"; exit 1; }
for pkg in postgresql@18 pgvector redis uv node; do
  brew list --versions "$pkg" >/dev/null || brew install "$pkg"
done

mkdir -p "$ROOT/.local"
if [ ! -d "$DATA" ]; then
  initdb -D "$DATA" -U postgres --auth=trust >/dev/null
fi
pg_ctl -D "$DATA" status >/dev/null 2>&1 || pg_ctl -D "$DATA" -l "$ROOT/.local/postgres.log" -o "-p $PG_PORT -k /tmp" -w start
psql -h 127.0.0.1 -p "$PG_PORT" -U postgres -tc "select 1 from pg_roles where rolname='zannote'" | grep -q 1 \
  || psql -h 127.0.0.1 -p "$PG_PORT" -U postgres -c "create role zannote login password 'zannote' superuser" -c "create database zannote owner zannote"
redis-cli ping >/dev/null 2>&1 || redis-server --daemonize yes --dir "$ROOT/.local" >/dev/null

export ZN_ENV=local ZN_DATABASE_URL="postgresql+asyncpg://zannote:zannote@127.0.0.1:$PG_PORT/zannote" \
  ZN_REDIS_URL=redis://localhost:6379/0 ZN_LLM_MODE=fake ZN_POLAR_MODE=fake ZN_TELEGRAM_MODE=fake ZN_OTEL_ENDPOINT=
(cd apps/api && uv sync -q && uv run alembic upgrade head)
[ -d apps/web/node_modules ] || (cd apps/web && npm ci)
[ -f apps/web/.env.local ] || printf 'NEXT_PUBLIC_DEV_LOGIN=true\nNEXT_PUBLIC_API_URL=http://localhost:8000\n' > apps/web/.env.local

trap 'kill 0' EXIT INT TERM
(cd apps/api && uv run uvicorn app.main:app --port 8000) &
(cd apps/api && uv run arq app.workers.worker.WorkerSettings) &
(cd apps/web && npm run dev) &
echo
echo "ZanNote: http://localhost:3000   (API: http://localhost:8000/docs)   Ctrl+C to stop"
wait
