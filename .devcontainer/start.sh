#!/usr/bin/env bash
# Starts the whole stack inside a GitHub Codespace (postgres+pgvector, pgbouncer, redis, api, worker, web).
# Test mode: fake LLM / fake payments / dev login — no API keys needed.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || cp .env.example .env
export WEB_URL="https://${CODESPACE_NAME:-local}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 2; done
docker compose -f docker-compose.yml -f .devcontainer/compose.codespaces.yml \
  up -d --build postgres pgbouncer redis migrate api worker web
echo
echo "ZanNote is starting at: ${WEB_URL}  (Ports tab -> 3000 -> Open in Browser)"
