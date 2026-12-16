# Telegram-бот команды: запуск

Один бот (`ZanNote Dev`) делает две вещи: принимает задачи с телефона (`agents/telegram_devbot`) и
присылает алерты прода (`agents/oncall`). Бот для клиентов (`apps/api`, webhook) — отдельный, его
токен здесь не используйте.

Токены и ключи не попадают в git, в чат и в скриншоты.

## 1. Создать бота
1. @BotFather → `/newbot` → имя `ZanNote Dev` → username на `bot`. Сохранить токен.
2. Группа команды для алертов → добавить бота → узнать id группы (отрицательное число; @RawDataBot,
   затем удалить его из группы).
3. Задачи боту пишите **в личный чат**: в группе бот по умолчанию видит только команды и ответы ему.
   Личный id покажет @RawDataBot.

## 2. Задачи с телефона
На компьютере с репозиторием, `gh auth login` и входом в Claude Code:

```bash
cd agents && uv sync
export ORCH_REPO=$(git rev-parse --show-toplevel)
read -rs DEVBOT_TOKEN && export DEVBOT_TOKEN        # вставить токен, Enter
read -rs GEMINI_API_KEY && export GEMINI_API_KEY    # нужен только для голосовых
export DEVBOT_ALLOWED_CHATS=<личный id>             # несколько — через запятую
uv run python -m telegram_devbot.bot
```

Компьютер не выключать, пока бот нужен. Команды: текст или голосовое — новая задача,
`/status <run>`, `/approve <run>` — в прод, `/decline <run>` — отклонить.

## 3. Алерты прода
Нужен `kubectl` с доступом к кластеру.

```bash
read -rs TG; read -rs GEM; read -rs GH   # токен бота, ключ Gemini, токен GitHub (только чтение)
NS=observability
HOOK=$(kubectl -n $NS get secret oncall-webhook -o jsonpath='{.data.token}' | base64 -d)
kubectl -n $NS create secret generic oncall-responder --dry-run=client -o yaml \
  --from-literal=GEMINI_API_KEY="$GEM" --from-literal=GH_READ_TOKEN="$GH" \
  --from-literal=ONCALL_TG_TOKEN="$TG" --from-literal=ONCALL_TG_CHAT="-5373144972" \
  --from-literal=ONCALL_WEBHOOK_TOKEN="$HOOK" | kubectl apply -f -
kubectl -n $NS create secret generic oncall-telegram --dry-run=client -o yaml \
  --from-literal=token="$TG" | kubectl apply -f -
kubectl apply -f infra/observability/oncall-responder.yaml
kubectl -n $NS rollout restart deploy/oncall-responder
kubectl -n $NS rollout status deploy/oncall-responder
```

Запасной канал без ИИ: id группы уже вписан в
`infra/observability/kube-prometheus-stack.values.yaml`, осталось применить `helm upgrade` для
`kube-prometheus-stack` из `infra/bootstrap.sh`. Если группа станет супергруппой, id сменится:
обновить его там и в `ONCALL_TG_CHAT`.

## 4. Проверить
- Написать боту небольшую настоящую задачу → в ответ приходят issue, PR и ссылка на dev.
- `bash scripts/evidence/gameday.sh gemini-outage` → алерт приходит в группу быстрее чем за 2 минуты.
- Скриншоты обоих чатов → `presentation/dev-info.md`.
