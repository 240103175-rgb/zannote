# Чек-лист до 17.12 23:59 — что осталось и кто делает

Аудит 13.12 по `final-project-requirements` (каждый пункт требования → файл в репо). Код,
спеки, скиллы, оркестратор, IaC и тесты готовы и зелёные: API 92 теста, web 31 unit,
Playwright E2E 10 (desktop + mobile), evals PASS, `make lint contract` чисто. Ниже то, что
**может сделать только команда**: реальные люди, реальный кластер, реальные скриншоты.
Ничего из этого нельзя выдумать — автоматический аудит и Q&A по каждому участнику это проверяют.

Внутренний дедлайн: **17.12 18:00** (коммиты после 23:59 не засчитываются).

## 🔴 Блокеры оценки (без них теряются целые разделы)
| # | Что | Требование | Кто | Где отметить |
|---|---|---|---|---|
| 1 | **≥ 15 интервью по Mom Test** с реальными ICP (HR/бухгалтеры/юристы ТОО). Друзья и одногруппники не считаются | 1.3 | все, ≥ 3 на человека | `docs/product/cusdev-log.md` → `cusdev-synthesis.md` |
| 2 | **≥ 20 внешних пользователей** (или 5 пилотных команд) + скриншот воронки UTM → регистрация → проверка → D7 | 1.5 | Product | `presentation/product-info.md`, слайд 2 |
| 3 | **3 цикла итераций < 24 ч**: отзыв → issue `iteration` → PR → запись в CHANGELOG с временем | 1.5 | все | `CHANGELOG.md` (шаблон внизу файла) |
| 4 | ✅ 15.12 **Кластер в kz1 поднят**, `zannote.kz`, `api.`, `dev.`, `obs.` открываются по HTTPS (Let's Encrypt, все 5 сертификатов Ready) | 3.1–3.4 | SRE | README |
| 5 | ✅ 15.12 **SSL Labs A+** для zannote.kz и api.zannote.kz; осталось сохранить скриншот | 3.2 | SRE | `docs/infra/tls-proof.md` (+ `.png`) |
| 6 | 🟡 15.12: smoke, 1K, 5K прогнаны на dev (реальные цифры в REPORT.md); 10K+ упирается в один узел гранта. **Нагрузка 7 уровней на dev.zannote.kz** (`make load TIER=… TARGET=https://dev.zannote.kz`, затем `snapshot_infra.sh` + `report.py`) + графики Grafana до/после | 2.6 | SRE | `docs/load-testing/REPORT.md` |
| 7 | **Запуск с телефона**: голос/текст в dev-бот → issue `phone-triggered` → PR → dev deploy; скриншоты чата + `orchestrator.cli show <run>` | 2.4 | AI | `presentation/dev-info.md` |
| 8 | **Game day**: 2 сценария из `docs/infra/GAME_DAY.md`, время алерта на телефон, ответ AI on-call | 3.6 | SRE + AI | `postmortem-01.md`, `GAME_DAY.md` |

## 🟡 Доказательства AI-эпохи (нужно ≥ 3; сейчас ни одно не закрыто данными)
| Метод | Что сделать | Файл |
|---|---|---|
| Anti-wrapper | 10 вопросов: ChatGPT vs ZanNote, таблица + запись экрана | `anti-wrapper.md` |
| Fake door | лендинг на zannote.kz + UTM-трафик, считать клики «Подключить Pro» (checkout intent) | `product-info.md` |
| Concierge | 5 реальных договоров проверить руками и ZanNote, сравнить (переопределён после gstack) | `concierge-pilot.md` |
| Outreach | 100 сообщений, отчёт: отправлено / ответили / звонки / регистрации | `outreach.md` |
| LOI/депозиты | ≥ 3 письма о намерениях или депозита | новый `docs/product/loi.md` |

## 🟢 Доделать по данным (быстро, когда появятся цифры)
- `docs/infra/finops.md` и колонка инфраструктуры в `unit_economics.py` — цены kz1 из прайса/биллинга; затем поправить сумму в `infra/billing/budget.json`.
- `docs/agents/FINOPS.md` — `uv run python -m orchestrator.finops` после реальных запусков.
- Колонка Evidence в `docs/agents/SKILLS_INVENTORY.md` для скиллов 5–19 — ссылки на PR/запуски, где скилл реально использовался.
- `docs/infra/backup-restore-drill.md` — RTO/RPO из реального дрилла.
- `/office-hours` повторить вживую с Product-лидом и дописать в `docs/product/office-hours.md`.
- Слайды: заполнить жёлтые поля в `presentation/deck/deck.html`, пересобрать PDF:
  `cd apps/web && node ../../presentation/deck/build.mjs` (скрипт печатает, сколько полей осталось).

## Перед сдачей (17.12)
```bash
gitleaks detect --source . --redact      # вся история, не только рабочее дерево
python3 scripts/ship.py status           # у каждого изменения есть issue с метками
```
- Каждый PR содержит `Closes #n`, у каждого issue есть метки.
- В Moodle загрузить **файл** `github-link.txt` со ссылкой на репозиторий (не в комментарий).
