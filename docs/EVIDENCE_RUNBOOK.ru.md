# Что осталось по Part 2 и Part 3 — пошагово (до 17.12 18:00)

Код, скрипты и шаблоны готовы. Осталось **запустить их на настоящем кластере** и положить в
репозиторий то, что они намерили. Ни одну цифру не вписываем «из головы»: аудит и Q&A по
каждому участнику это проверяют. Каждый пункт — своим issue с метками и PR со своего аккаунта.

| # | Что | Кто | Время | Результат в репо |
|---|---|---|---|---|
| 1 | Скриншот SSL Labs | SRE | 5 мин | `docs/infra/tls-proof.png` |
| 2 | Запуск фичи с телефона | AI | 30–60 мин | `presentation/dev-info.md` |
| 3 | Game day, 2 сценария | SRE + AI | ~1 ч | `docs/infra/gameday/*.md`, `postmortem-01.md` |
| 4 | Дрилл восстановления БД | SRE | ~40 мин (в основном ожидание) | `docs/infra/backup-restore-drill.md` |
| 5 | Нагрузка 10K → 100K | SRE | 2–3 ч, тратит грант | `docs/load-testing/REPORT.md` + скриншоты |
| 6 | FinOps из биллинга | SRE | 20 мин | `docs/infra/finops.md`, `docs/agents/FINOPS.md` |
| 7 | Доказательства для скиллов 5–19 | все | 1–2 ч | колонка Evidence в `docs/agents/SKILLS_INVENTORY.md` |
| 8 | Пересобрать слайды | Product | 15 мин | `presentation/final_presentation.pdf` |

Общая подготовка: `kubectl` смотрит на кластер zannote (`yc managed-kubernetes cluster get-credentials
--id <id> --external`), `yc` залогинен в нужный каталог, есть `jq`, `k6`, `helm`.

## 1. TLS (3.2)
Открыть https://www.ssllabs.com/ssltest/analyze.html?d=zannote.kz и `?d=api.zannote.kz`, дождаться
оценки (A+ уже есть), сделать скриншот и сохранить как `docs/infra/tls-proof.png`.

## 2. Фича с телефона (2.4)
1. Голосом или текстом написать dev-боту в Telegram небольшую, но настоящую фичу (например,
   «добавь кнопку копировать ссылку на статью в отчёте проверки»).
2. Бот задаёт уточнения → оркестратор создаёт issue с меткой `phone-triggered` → PR → деплой на
   dev.zannote.kz → бот присылает ссылку, PR, тесты и стоимость.
3. `cd agents && uv run python -m orchestrator.cli show <run-id>` — вывод вставить в
   `presentation/dev-info.md` (раздел «Phone-triggered run»), туда же скриншоты чата, номер issue
   и PR, и вписать run id / issue / PR в таблицу «Proof».

## 3. Game day (3.6)
Перед запуском: в `infra/observability/kube-prometheus-stack.values.yaml` у резервного
получателя `telegram-direct` стоит `chat_id: -1000000000000` — это заглушка. Впишите id
настоящего чата команды (бот @RawDataBot покажет его), иначе запасной канал алертов не работает.

```bash
bash scripts/evidence/gameday.sh pod-kill        # prod: убивает ОДИН под api под трафиком
bash scripts/evidence/gameday.sh gemini-outage   # dev: «роняет» Gemini, ждёт алерт на телефон
```
- Скрипт сам пишет хронологию в `docs/infra/gameday/<дата>-<сценарий>.md`: когда внесли сбой,
  когда под снова Ready, сколько было ошибок, когда сработал алерт.
- Во втором сценарии он спросит время прихода сообщения в Telegram и назвал ли AI on-call Gemini
  причиной — ответьте по телефону. Сделайте скриншоты Telegram и Grafana.
- Всё возвращается в норму само, даже если нажать Ctrl-C.
- **Важно:** в prod сейчас `api.replicas: 1`. Если первый сценарий покажет простой, это честная
  находка для `postmortem-01.md` (action item: 2 реплики), а не повод переписывать цифры.
- `DRY_RUN=1` перед командой — показать, что будет сделано, ничего не меняя.

Потом заполнить `docs/infra/postmortem-01.md` фактами из отчёта.

## 4. Восстановление БД (3.6)
```bash
bash scripts/evidence/restore_drill.sh
```
Берёт факты прод-базы через под api (пароль нигде не светится), восстанавливает копию на момент
T0 в новый кластер, сверяет таблицы и pgvector, считает RTO/RPO, дописывает строку в
`docs/infra/backup-restore-drill.md` и удаляет копию (она платная).

## 5. Нагрузка 10K–100K (2.6)
10K и выше запускаются распределённо через k6-operator на пуле `loadgen`.
1. В `infra/terraform/profiles/grant.tfvars` временно: `loadgen_nodes_max = 3`, `apps_nodes.max = 4`,
   `terraform apply` (через PR в `infra`, как обычно).
2. ```bash
   cd load-testing && bash load_all.sh            # 10k 25k 50k 75k 100k, k6-operator ставится сам
   ```
   После каждого уровня таблица в `REPORT.md` обновляется. Если ошибок больше 10 %, скрипт
   останавливается: это **точка отказа**, её и надо описать в «Bottleneck & tuning log».
   `FORCE=1` — прогнать остальные уровни всё равно (полезно показать, как именно ломается).
3. Скриншоты Grafana (RED + USE) для окна каждого уровня → `docs/load-testing/`.
4. Вернуть `loadgen_nodes_max = 0`, `apps_nodes.max = 3`, `terraform apply`.

## 6. FinOps
- Консоль биллинга Yandex Cloud → детализация по сервисам за последние дни → цифры в таблицы
  `docs/infra/finops.md` (idle и окно нагрузочного теста).
- `cd agents && uv run python -m orchestrator.finops > ../docs/agents/FINOPS.md` после реальных
  запусков оркестратора (пункт 2 даёт как минимум один).

## 7. Скиллы
В `SKILLS_INVENTORY.md` доказательства есть у скиллов 1–4 и 7–8, требование — 10+. Для остальных
реально запустить скилл и дать ссылку: `/qa` на dev.zannote.kz, `/review` на любом PR,
`semgrep` (лог CI), `differential-review` на PR из пункта 2, `systematic-debugging` на баге из
game day, k6-скиллы — на `load_all.sh`.

## 8. Слайды
`cd apps/web && node ../../presentation/deck/build.mjs` — скрипт покажет, сколько жёлтых полей
осталось. Заполнять только цифрами из пунктов выше.

## Перед сдачей
```bash
gitleaks detect --source . --redact
python3 scripts/ship.py status
```
В Moodle — файл `github-link.txt` со ссылкой на репозиторий.

## Что исправлено вместе с этим набором
- Распределённая нагрузка (10K+) не могла запуститься: ConfigMap плоский, и `hybrid.js` не
  находил `./lib/*.js` и `config/tiers.json`. Теперь `run.sh` собирает `k6 archive`.
- Результаты распределённых прогонов писались только в Prometheus, и `report.py` их не видел —
  добавлен `load-testing/prom_summary.py`.
- Строка «not run yet» в таблице отчёта имела 13 колонок при 11 в заголовке.
- Алерт `ExternalIntegrationCircuitOpen` ждал 2 минуты (`for: 2m`), поэтому физически не мог
  прийти на телефон быстрее 2 минут, как требует 3.6. Теперь `for: 1m`.
- В `GAME_DAY.md` команда `delete pod -l app=api` удаляла все поды сразу, а PDB от `kubectl delete`
  не защищает. Скрипт удаляет один под.
