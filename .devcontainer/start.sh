#!/usr/bin/env bash
# Starts the whole stack inside a GitHub Codespace (postgres+pgvector, pgbouncer, redis, api, worker, web).
# Test mode: fake LLM / fake payments / dev login — no API keys needed.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || cp .env.example .env
# Real AI answers: add a Codespaces secret ZN_GEMINI_API_KEY (GitHub -> Settings -> Codespaces ->
# Secrets, give this repo access). The key goes only into the git-ignored .env, never into the log.
if [ -n "${ZN_GEMINI_API_KEY:-}" ]; then
  grep -v '^ZN_LLM_MODE=\|^ZN_GEMINI_API_KEY=' .env > .env.tmp
  { cat .env.tmp; echo "ZN_LLM_MODE=gemini"; printf 'ZN_GEMINI_API_KEY=%s\n' "$ZN_GEMINI_API_KEY"; } > .env
  rm -f .env.tmp; chmod 600 .env
  echo "AI: Gemini (live answers)"
else
  echo "AI: test mode (extractive answers). For live Gemini answers add the Codespaces secret ZN_GEMINI_API_KEY."
fi
export WEB_URL="https://${CODESPACE_NAME:-local}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 2; done
docker compose -f docker-compose.yml -f .devcontainer/compose.codespaces.yml \
  up -d --build postgres pgbouncer redis migrate api worker web
echo
echo "ZanNote is starting at: ${WEB_URL}  (Ports tab -> 3000 -> Open in Browser)"
