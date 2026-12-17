#!/usr/bin/env bash
# Starts the phone bot with one command in a GitHub Codespace (or any Linux with docker, node, gh):
#   bash scripts/devbot.sh
# Asks for the bot token and the allowed chat id; nothing secret is written to disk or printed.
# Guide: docs/agents/TELEGRAM_BOT.ru.md
set -euo pipefail
cd "$(dirname "$0")/.."
step() { printf '\n== %s\n' "$*"; }
die() { printf '\nОШИБКА: %s\n' "$*" >&2; exit 1; }

step "1/5 Программы"
for c in docker node npm git gh; do
  command -v "$c" >/dev/null || die "нет программы $c. Запускайте в Codespace этого репозитория (F1 -> Rebuild Container, если он старый)."
done
command -v make >/dev/null || { sudo apt-get update -qq && sudo apt-get install -y -qq make >/dev/null; }
export PATH="$HOME/.local/bin:$PATH"
command -v uv >/dev/null || curl -LsSf https://astral.sh/uv/0.5.11/install.sh | sh >/dev/null 2>&1
command -v uv >/dev/null || die "не установился uv"
command -v claude >/dev/null || npm install -g --silent @anthropic-ai/claude-code
echo "ok"

step "2/5 Вход в GitHub"
# A Codespace's own token may not start workflows; the bot acts with your normal login instead.
unset GITHUB_TOKEN GH_TOKEN
gh auth status >/dev/null 2>&1 || gh auth login --hostname github.com --git-protocol https --web --scopes workflow
gh auth setup-git
[ "$(gh api 'repos/{owner}/{repo}' --jq .permissions.push)" = true ] || die "у этого аккаунта нет прав на запись в репозиторий"
echo "ok: $(gh api user --jq .login)"

step "3/5 Вход в Claude Code"
claude_ok() { claude -p "Reply with the single word ok" --max-turns 1 >/dev/null 2>&1; }
claude_ok || { echo "Сейчас откроется Claude Code. Войдите в аккаунт, затем наберите /exit."; claude || true; }
claude_ok || die "Claude Code не отвечает: нет входа или кончился лимит. Запустите claude и проверьте."
echo "ok"

step "4/5 База для тестов"
[ -f .env ] || cp .env.example .env
for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 2; done
docker compose up -d --wait postgres >/dev/null 2>&1 || die "не запустилась база: docker compose logs postgres"
docker compose up -d redis >/dev/null 2>&1
docker compose stop api worker web >/dev/null 2>&1 || true   # memory for the tests
has_db=$(docker compose exec -T postgres psql -qAtU zannote -c "SELECT count(*) FROM pg_database WHERE datname='zannote_test'")
[ "$has_db" = 1 ] || docker compose exec -T postgres createdb -U zannote zannote_test
echo "ok"

step "5/5 Бот"
if [ -z "${DEVBOT_TOKEN:-}" ]; then
  read -rsp "Вставьте токен бота и нажмите Enter (на экране он не появится): " DEVBOT_TOKEN; echo
fi
if [ -z "${DEVBOT_ALLOWED_CHATS:-}" ]; then
  read -rp "Ваш id в Telegram: " DEVBOT_ALLOWED_CHATS
fi
[ -n "$DEVBOT_TOKEN" ] || die "токен пустой"
[[ "$DEVBOT_ALLOWED_CHATS" =~ ^-?[0-9]+(,-?[0-9]+)*$ ]] || die "id должен быть числом"
export DEVBOT_TOKEN DEVBOT_ALLOWED_CHATS
ORCH_REPO=$(pwd); export ORCH_REPO
echo "Бот запускается. Не закрывайте эту вкладку. Остановить: Ctrl+C."
cd agents && exec uv run --frozen python -m telegram_devbot.bot
