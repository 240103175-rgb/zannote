# Аудит взаимодействий ZanNote (#269)

Цель — проверить, что **каждый видимый интерактивный элемент** делает то, что обещает: кнопки,
ссылки, вкладки, меню, формы, «назад», на каждой странице и на трёх ширинах экрана.

## Как проверяли

Скрипт `apps/web/scripts/interaction-audit.mjs` (Playwright, настоящий Chromium) на локальном
стенде (`next start` + FastAPI + Postgres + Redis + arq, `ZN_LLM_MODE=fake`). Прод не трогали:
аккаунты одноразовые (`audit-<время>@zannote.kz`, админ `audit-admin@zannote.kz`).

1. **Данные.** Скрипт создаёт владельца, блокнот с Трудовым кодексом из библиотеки и договором,
   проверку договора, вопрос, опубликованный ответ и ссылку-приглашение.
2. **Страницы.** 21 маршрут: публичные (главная, тарифы, документы, вход/регистрация, 404,
   приглашение, опубликованный ответ, **библиотека законов, поиск, страница закона**),
   рабочие (блокноты, блокнот, вкладка проверки, аккаунт, оплата, админка — как обычный
   пользователь и как админ).
3. **Ширины.** 1280, 768 и 390 px: горизонтальная прокрутка, ошибки в консоли, упавшие запросы,
   элементы меньше 24×24 px (WCAG 2.2, 2.5.8).
4. **Клик по каждому элементу** на свежей загрузке страницы. Записывается, что реально произошло:
   смена адреса, новая вкладка, скачивание, диалог браузера, копирование в буфер, печать,
   запросы к API, изменения интерфейса. Нет эффекта — ищется причина (ссылка на ту же страницу,
   уже выбранная вкладка, браузер не дал отправить пустую форму), иначе — «❌ check».
5. **Ссылки** — HTTP-статус каждой внутренней ссылки.
6. **Покрытие e2e** — какие Playwright-тесты (`apps/web/e2e`) используют `data-testid` элемента.

Не нажимаются (они завершают сессию самого аудита или удаляют данные; их проверяют e2e-тесты
со своими одноразовыми аккаунтами): «Выйти», «Выйти на всех других устройствах»,
«Удалить аккаунт навсегда», «Удалить навсегда».

Перегенерировать:

```bash
cd apps/web
PW_CHROMIUM_PATH=/opt/pw-browsers/chromium node scripts/interaction-audit.mjs audit.json
node scripts/audit-report.mjs audit.json
```

## Итог последнего прогона

| | |
|---|---|
| Маршрутов | 21 (× 3 ширины) |
| Интерактивных элементов | 389 |
| Клик дал проверенный эффект | 322 |
| Без эффекта, но так и задумано | 25 (ссылка на открытую страницу, выбранная вкладка, пустая обязательная форма) |
| Внешние ссылки / почта | 11 |
| Поля ввода и неактивные кнопки | 30 (их заполняют e2e-тесты) |
| Пропущены как необратимые | 1 (покрыты e2e) |
| **Сломанных элементов** | **0** |
| **Горизонтальная прокрутка** | **0 на всех страницах и ширинах** |
| Битых внутренних ссылок | 0 |

Ошибки в консоли и упавшие запросы в итоге — только ожидаемые: `404` на странице 404 и
`ERR_ABORTED` на предзагрузке, которую браузер отменяет, когда приглашение сразу перенаправляет.

## Что нашли и исправили

| Находка | Причина | Исправление |
|---|---|---|
| Кнопки и ссылки меньше 24 px на телефоне: логотип, «Войти», меню в подвале, «Переименовать», «Удалить», «Поделиться», «← Все блокноты», «← Все тарифы», «Забыли пароль?», «Удалить» у источника, хлебные крошки и «← Все законы» в библиотеке, «Поделиться ответом», «Скопировать» | ссылки-кнопки без отступов | высота не меньше 24–40 px: `ui.module.css`, `SiteHeader`, подвал, `AuthForm`, `workspace`, `SourcesPanel`, `AnswerView`, `library`, `checkout` |
| Закон, добавленный админом **текстом**, проверка договора выбирала вместо самого договора | у копии закона не было `uri`, она выглядела как документ пользователя | копия получает `uri = library:<slug>`, фронт отличает законы через `isLawSource` (#270, PR #271) |
| После аудита страницы аккаунта, оплаты и приглашения отдавали 401 | аудит сам нажимал «Выйти на всех других устройствах», и кнопка честно сбрасывала его сохранённую сессию | **не баг сайта**; кнопка добавлена в список «не нажимать» |
| Ссылка «Перейти к содержанию» «не нажималась» | она видна только при фокусе с клавиатуры | аудит нажимает её как пользователь клавиатуры: Tab + Enter |

Оставлены как есть (исключение WCAG 2.5.8 для ссылок внутри предложения): «условиями
использования», «политикой конфиденциальности», «Войдите», «Зарегистрируйтесь»,
`support@zannote.kz`, «Проверьте их до 31 декабря», ссылки на статьи внутри текста ответа,
«оригинал на adilet.zan.kz».

## Честный статус по большому ТЗ («COMPLETE PRODUCT EXPANSION»)

Срок — 17 декабря 23:59. Сначала делаем то, что можно довести до проверенного состояния.

| Направление | Статус |
|---|---|
| Каждая кнопка работает, инвентарь взаимодействий | ✅ сделано и проверено (этот документ) |
| Библиотека законов без adilet: каталог, страница закона по статьям, поиск по номеру статьи и словам, ссылка и цитата на статью, «задать вопрос по закону» | ✅ сделано и проверено, на проде (#270, PR #271) |
| Проверка договора: пункт за пунктом, ссылки на статьи, «Как переписать», история, экспорт | ✅ сделано и проверено (#242, #263) |
| Блокноты: источники, вопросы с цитатами, общий доступ по ролям, публикация ответа | ✅ сделано и проверено |
| Админка: статистика, тексты, тарифы, библиотека | ✅ сделано и проверено (#265) |
| Фильтры находок, «принять / отклонить», заметка к пункту | ✅ сделано и проверено: на сервере, фильтры в адресе страницы (#273) |
| Главная кабинета: «Требует внимания» (неразобранные нарушения со ссылкой прямо на пункт договора), «Последние действия», сводка | ✅ сделано и проверено на компьютере и телефоне (#290) |
| Сохранённые статьи законов с заметками, «Вернуть» после удаления, блок на главной | ✅ сделано и проверено (#294) |
| Кнопки тарифов: без тупика и без ошибки 500, честное «оплата не подключена» | ✅ сделано и проверено; настоящую оплату Polar на проде можно проверить только с ключами Polar (#292) |
| Отдельный раздел «Документы» (папки, теги, корзина, версии) | ○ в плане — документы живут внутри блокнотов |
| Общий поиск и окно команд (Ctrl+K / ⌘K, кнопка «Поиск» в шапке) | ✅ сделано и проверено: блокноты, документы, вопросы, проверки, статьи законов, действия; только свои данные (#275) |
| Document Studio, сравнение версий, календарь и задачи, уведомления | ○ в плане, не начато — не показываем на сайте, чтобы не было пустых кнопок |
| История редакций статей, подписка на изменения закона | ○ в плане: нужен источник проверенных редакций |
| Казахский и английский интерфейс | ○ в плане |

---

## Подробный инвентарь (сгенерирован)

Run: 2026-12-16T00:48:28.336Z against http://localhost:3000. Elements: 389, verified effect: 347, needing a look: 0.

### Routes

| Route | Page | Lands on | Elements | 1280 overflow | 768 overflow | 390 overflow | Console errors | Failed requests |
|---|---|---|---|---|---|---|---|---|
| `/` | Главная | `/` | 19 | 0 | 0 | 0 | 0 | 0 |
| `/pricing` | Тарифы | `/pricing` | 20 | 0 | 0 | 0 | 0 | 0 |
| `/privacy` | Конфиденциальность | `/privacy` | 13 | 0 | 0 | 0 | 0 | 0 |
| `/terms` | Условия | `/terms` | 13 | 0 | 0 | 0 | 0 | 0 |
| `/login` | Вход | `/login` | 13 | 0 | 0 | 0 | 0 | 0 |
| `/register` | Регистрация | `/register` | 16 | 0 | 0 | 0 | 0 | 0 |
| `/join/unknown-token` | Неверное приглашение | `/register?next=%2Fjoin%2Funknown-token` | 16 | 0 | 0 | 0 | 0 | failed /icon.svg?5dbec0566c45c34e net::ERR_ABORTED; failed /?_rsc=… net::ERR_ABORTED; failed /library?_rsc=… net::ERR_ABORTED |
| `/library` | Библиотека законов | `/library` | 27 | 0 | 0 | 0 | 0 | 0 |
| `/library?q=%D1%81%D1%82.%2052` | Поиск по библиотеке | `/library?q=%D1%81%D1%82.%2052` | 33 | 0 | 0 | 0 | 0 | 0 |
| `/library/labor-code` | Страница закона | `/library/labor-code` | 24 | 0 | 0 | 0 | 0 | 0 |
| `/this-page-does-not-exist` | 404 | `/this-page-does-not-exist` | 6 | 0 | 0 | 0 | Failed to load resource: the server responded with a status of 404 (Not Found) | 404 GET /this-page-does-not-exist |
| `/a/:slug` | Опубликованный ответ | `/a/:slug` | 5 | 0 | 0 | 0 | 0 | 0 |
| `/app` | Мои блокноты | `/app` | 11 | 0 | 0 | 0 | 0 | 0 |
| `/app/n/:id` | Блокнот: вопросы | `/app/n/:id` | 35 | 0 | 0 | 0 | 0 | 0 |
| `/app/n/:id?tab=review&review=:id` | Блокнот: проверка договора | `/app/n/:id?tab=review&review=:id` | 34 | 0 | 0 | 0 | 0 | 0 |
| `/app/account` | Аккаунт | `/app/account` | 31 | 0 | 0 | 0 | 0 | 0 |
| `/app/admin` | Админка (не админ) | `/app/admin` | 7 | 0 | 0 | 0 | 0 | 0 |
| `/billing/checkout?plan=pro` | Оформление Pro | `/billing/checkout?plan=pro` | 15 | 0 | 0 | 0 | 0 | 0 |
| `/billing/success` | Оплата прошла | `/billing/success` | 6 | 0 | 0 | 0 | 0 | 0 |
| `/join/:token` | Приглашение (уже участник) | `/app/n/:id` | 35 | 0 | 0 | 0 | 0 | failed /_next/static/chunks/app/library/page-d4a54ecd7fd56932.js net::ERR_ABORTED |
| `/app/admin` | Админка (админ) | `/app/admin` | 10 | 0 | 0 | 0 | 0 | 0 |

### `/` — Главная

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /#main |  |  | ✅ |
| ZanNote, на главную | navigation | expected: link to the page already open (link 200) |  |  | ✅ no-op by design |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Как работает | navigation | url → /#how |  |  | ✅ |
| Тарифы | navigation | url → /#pricing |  |  | ✅ |
| Войти `nav-login` | navigation | url → /login (link 200) | GET /v1/auth/providers |  | ✅ |
| Регистрация `nav-register` | navigation | url → /register (link 200) | GET /v1/auth/providers |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Проверьте их до 31 декабря | navigation | url → /register?utm_content=newyear (link 200) | GET /v1/auth/providers |  | ✅ |
| Проверить свой договор | navigation | url → /register?utm_content=hero (link 200) | GET /v1/auth/providers |  | ✅ |
| Начать бесплатно `start-free` | navigation | url → /register?utm_content=pricing_free (link 200) | GET /v1/auth/providers |  | ✅ |
| Подключить Pro `checkout-pro` | action | url → /register?intent=pro | POST /v1/billing/checkout, GET /v1/auth/providers | landing | ✅ |
| Подключить для команды `checkout-team` | action | url → /register?intent=team | POST /v1/billing/checkout, GET /v1/auth/providers | account | ✅ |
| Как работает | navigation | url → /#how (link 200) |  |  | ✅ |
| Библиотека законов | navigation | url → /library (link 200) |  |  | ✅ |
| Тарифы | navigation | url → /pricing (link 200) |  |  | ✅ |
| Условия использования | navigation | url → /terms (link 200) |  |  | ✅ |
| Конфиденциальность | navigation | url → /privacy (link 200) |  |  | ✅ |
| support@zannote.kz | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |

Tap targets under 24 px at 390 px: Проверьте их до 31 декабря

### `/pricing` — Тарифы

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /pricing#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Войти `nav-login` | navigation | url → /login (link 200) | GET /v1/auth/providers |  | ✅ |
| Регистрация `nav-register` | navigation | url → /register (link 200) | GET /v1/auth/providers |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Начать бесплатно `start-free` | navigation | url → /register?utm_content=pricing_free (link 200) | GET /v1/auth/providers |  | ✅ |
| Подключить Pro `checkout-pro` | action | url → /register?intent=pro | POST /v1/billing/checkout, GET /v1/auth/providers | landing | ✅ |
| Подключить для команды `checkout-team` | action | url → /register?intent=team | POST /v1/billing/checkout, GET /v1/auth/providers | account | ✅ |
| Можно ли начать бесплатно? | action | UI changed (1 DOM mutations) |  |  | ✅ |
| Как отменить подписку? | action | UI changed (1 DOM mutations) |  |  | ✅ |
| Что будет с документами, если лимит закончится? | action | UI changed (1 DOM mutations) |  |  | ✅ |
| Как работает тариф «Команда»? | action | UI changed (1 DOM mutations) |  |  | ✅ |
| Нужен счёт на ТОО? | action | UI changed (1 DOM mutations) |  |  | ✅ |
| Как работает | navigation | url → /#how (link 200) |  |  | ✅ |
| Библиотека законов | navigation | url → /library (link 200) |  |  | ✅ |
| Тарифы | navigation | expected: link to the page already open (link 200) |  |  | ✅ no-op by design |
| Условия использования | navigation | url → /terms (link 200) |  |  | ✅ |
| Конфиденциальность | navigation | url → /privacy (link 200) |  |  | ✅ |
| support@zannote.kz | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |

### `/privacy` — Конфиденциальность

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /privacy#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Войти `nav-login` | navigation | url → /login (link 200) | GET /v1/auth/providers |  | ✅ |
| Регистрация `nav-register` | navigation | url → /register (link 200) | GET /v1/auth/providers |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| support@zannote.kz | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |
| Как работает | navigation | url → /#how (link 200) |  |  | ✅ |
| Библиотека законов | navigation | url → /library (link 200) |  |  | ✅ |
| Тарифы | navigation | url → /pricing (link 200) |  |  | ✅ |
| Условия использования | navigation | url → /terms (link 200) |  |  | ✅ |
| Конфиденциальность | navigation | expected: link to the page already open (link 200) |  |  | ✅ no-op by design |
| support@zannote.kz | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |

Tap targets under 24 px at 390 px: support@zannote.kz

### `/terms` — Условия

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /terms#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Войти `nav-login` | navigation | url → /login (link 200) | GET /v1/auth/providers |  | ✅ |
| Регистрация `nav-register` | navigation | url → /register (link 200) | GET /v1/auth/providers |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| support@zannote.kz | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |
| Как работает | navigation | url → /#how (link 200) |  |  | ✅ |
| Библиотека законов | navigation | url → /library (link 200) |  |  | ✅ |
| Тарифы | navigation | url → /pricing (link 200) |  |  | ✅ |
| Условия использования | navigation | expected: link to the page already open (link 200) |  |  | ✅ no-op by design |
| Конфиденциальность | navigation | url → /privacy (link 200) |  |  | ✅ |
| support@zannote.kz | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |

Tap targets under 24 px at 390 px: support@zannote.kz

### `/login` — Вход

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /login#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Вход `tab-login` | navigation | expected: link to the page already open (link 200) |  |  | ✅ no-op by design |
| Регистрация `tab-register` | navigation | url → /register (link 200) | GET /v1/auth/providers |  | ✅ |
| you@company.kz `auth-email` | form-field | input (filled by form tests) |  | account, auth.ts, feedback, invite | — |
| Ваш пароль `auth-password` | form-field | input (filled by form tests) |  | account, auth.ts, feedback, invite | — |
| Показать пароль | action | UI changed (8 DOM mutations) |  |  | ✅ |
| Забыли пароль? | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |
| Войти `auth-submit` | form-submit | expected: browser blocks the empty form (2 required fields) |  | account, auth.ts, feedback, invite | ✅ no-op by design |
| Тестовый вход без пароля (только dev) `dev-login` | action | UI changed (7 DOM mutations) |  |  | ✅ |
| Зарегистрируйтесь | navigation | url → /register (link 200) | GET /v1/auth/providers |  | ✅ |

Tap targets under 24 px at 390 px: Зарегистрируйтесь

### `/register` — Регистрация

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /register#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Вход `tab-login` | navigation | url → /login (link 200) | GET /v1/auth/providers |  | ✅ |
| Регистрация `tab-register` | navigation | expected: link to the page already open (link 200) |  |  | ✅ no-op by design |
| Айгерим Серикова `auth-name` | form-field | input (filled by form tests) |  | auth.ts, invite | — |
| you@company.kz `auth-email` | form-field | input (filled by form tests) |  | account, auth.ts, feedback, invite | — |
| Не короче 8 символов `auth-password` | form-field | input (filled by form tests) |  | account, auth.ts, feedback, invite | — |
| Показать пароль | action | UI changed (13 DOM mutations) |  |  | ✅ |
| auth-password2 `auth-password2` | form-field | input (filled by form tests) |  | auth.ts, invite | — |
| Зарегистрироваться `auth-submit` | form-submit | expected: browser blocks the empty form (4 required fields) |  | account, auth.ts, feedback, invite | ✅ no-op by design |
| условиями использования | navigation | url → /terms (link 200) |  |  | ✅ |
| политикой конфиденциальности | navigation | url → /privacy (link 200) |  |  | ✅ |
| Тестовый вход без пароля (только dev) `dev-login` | action | UI changed (12 DOM mutations) |  |  | ✅ |
| Войдите | navigation | url → /login (link 200) | GET /v1/auth/providers |  | ✅ |

Tap targets under 24 px at 390 px: условиями использования, политикой конфиденциальности, Войдите

### `/join/unknown-token` — Неверное приглашение

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /register?next=%2Fjoin%2Funknown-token#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Вход `tab-login` | navigation | url → /login?next=%2Fjoin%2Funknown-token (link 200) | GET /v1/auth/providers |  | ✅ |
| Регистрация `tab-register` | navigation | expected: link to the page already open (link 200) |  |  | ✅ no-op by design |
| Айгерим Серикова `auth-name` | form-field | input (filled by form tests) |  | auth.ts, invite | — |
| you@company.kz `auth-email` | form-field | input (filled by form tests) |  | account, auth.ts, feedback, invite | — |
| Не короче 8 символов `auth-password` | form-field | input (filled by form tests) |  | account, auth.ts, feedback, invite | — |
| Показать пароль | action | UI changed (13 DOM mutations) |  |  | ✅ |
| auth-password2 `auth-password2` | form-field | input (filled by form tests) |  | auth.ts, invite | — |
| Зарегистрироваться `auth-submit` | form-submit | expected: browser blocks the empty form (4 required fields) |  | account, auth.ts, feedback, invite | ✅ no-op by design |
| условиями использования | navigation | url → /terms (link 200) |  |  | ✅ |
| политикой конфиденциальности | navigation | url → /privacy (link 200) |  |  | ✅ |
| Тестовый вход без пароля (только dev) `dev-login` | action | UI changed (12 DOM mutations) |  |  | ✅ |
| Войдите | navigation | url → /login?next=%2Fjoin%2Funknown-token (link 200) | GET /v1/auth/providers |  | ✅ |

Tap targets under 24 px at 390 px: условиями использования, политикой конфиденциальности, Войдите

### `/library` — Библиотека законов

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /library#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | expected: link to the page already open (link 200) |  |  | ✅ no-op by design |
| Войти `nav-login` | navigation | url → /login (link 200) | GET /v1/auth/providers |  | ✅ |
| Регистрация `nav-register` | navigation | url → /register (link 200) | GET /v1/auth/providers |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Главная | navigation | url → / (link 200) |  |  | ✅ |
| Поиск по законам `library-q` | form-field | input (filled by form tests) |  | law-library | — |
| Найти `library-search` | form-submit | UI changed (2 DOM mutations) |  | law-library | ✅ |
| Трудовой кодекс РК Приём и увольнение, отпуска, зарплата, рабочее врем `library-law` | navigation | url → /library/labor-code (link 200) |  | library | ✅ |
| Гражданский кодекс РК (Общая часть) Сделки, договоры, сроки исковой да `library-law` | navigation | url → /library/civil-code-general (link 200) |  | library | ✅ |
| Гражданский кодекс РК (Особенная часть) Купля-продажа, аренда, подряд, `library-law` | navigation | url → /library/civil-code-special (link 200) |  | library | ✅ |
| Кодекс об административных правонарушениях РК Штрафы, административная `library-law` | navigation | url → /library/administrative-code (link 200) |  | library | ✅ |
| Закон «О защите прав потребителей» Возврат и обмен товара, гарантия, н `library-law` | navigation | url → /library/consumer-protection (link 200) |  | library | ✅ |
| Кодекс «О браке (супружестве) и семье» Брак и развод, алименты, раздел `library-law` | navigation | url → /library/marriage-family-code (link 200) |  | library | ✅ |
| Тестовый кодекс mxpc621s Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-9157412442 (link 200) |  | library | ✅ |
| Тестовый кодекс mxpc6mih Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-19dc4eb5bd (link 200) |  | library | ✅ |
| Тестовый кодекс mxpca5pu Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-a559550e54 (link 200) |  | library | ✅ |
| Тестовый кодекс mxpcijib Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-648c66be5f (link 200) |  | library | ✅ |
| Тестовый кодекс mxpdk2se Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-5de9a57580 (link 200) |  | library | ✅ |
| Тестовый кодекс mxpe9vhc Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-cd3d0087a3 (link 200) |  | library | ✅ |
| Как работает | navigation | url → /#how (link 200) |  |  | ✅ |
| Библиотека законов | navigation | expected: link to the page already open (link 200) |  |  | ✅ no-op by design |
| Тарифы | navigation | url → /pricing (link 200) |  |  | ✅ |
| Условия использования | navigation | url → /terms (link 200) |  |  | ✅ |
| Конфиденциальность | navigation | url → /privacy (link 200) |  |  | ✅ |
| support@zannote.kz | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |

### `/library?q=%D1%81%D1%82.%2052` — Поиск по библиотеке

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /library?q=%D1%81%D1%82.%2052#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Войти `nav-login` | navigation | url → /login (link 200) | GET /v1/auth/providers |  | ✅ |
| Регистрация `nav-register` | navigation | url → /register (link 200) | GET /v1/auth/providers |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Главная | navigation | url → / (link 200) |  |  | ✅ |
| Поиск по законам `library-q` | form-field | input (filled by form tests) |  | law-library | — |
| Найти `library-search` | form-submit | url → /library?q=%D1%81%D1%82.+52 |  | law-library | ✅ |
| Трудовой кодекс РК · Глава 9 > Статья 52 Статья 52. Расторжение трудов `library-hit` | navigation | url → /library/labor-code?article=0&from=%2Flibrary%3Fq%3D%25D1%2581%25D1%2582.%2B52 (link 200) |  | law-library | ✅ |
| Гражданский кодекс РК (Общая часть) · Глава 9 > Статья 52 Статья 52. Р `library-hit` | navigation | url → /library/civil-code-general?article=0&from=%2Flibrary%3Fq%3D%25D1%2581%25D1%2582.%2B52 (link 200) |  | law-library | ✅ |
| Гражданский кодекс РК (Особенная часть) · Глава 9 > Статья 52 Статья 5 `library-hit` | navigation | url → /library/civil-code-special?article=0&from=%2Flibrary%3Fq%3D%25D1%2581%25D1%2582.%2B52 (link 200) |  | law-library | ✅ |
| Кодекс об административных правонарушениях РК · Глава 9 > Статья 52 Ст `library-hit` | navigation | url → /library/administrative-code?article=0&from=%2Flibrary%3Fq%3D%25D1%2581%25D1%2582.%2B52 (link 200) |  | law-library | ✅ |
| Закон «О защите прав потребителей» · Глава 9 > Статья 52 Статья 52. Ра `library-hit` | navigation | url → /library/consumer-protection?article=0&from=%2Flibrary%3Fq%3D%25D1%2581%25D1%2582.%2B52 (link 200) |  | law-library | ✅ |
| Кодекс «О браке (супружестве) и семье» · Глава 9 > Статья 52 Статья 52 `library-hit` | navigation | url → /library/marriage-family-code?article=0&from=%2Flibrary%3Fq%3D%25D1%2581%25D1%2582.%2B52 (link 200) |  | law-library | ✅ |
| Трудовой кодекс РК Приём и увольнение, отпуска, зарплата, рабочее врем `library-law` | navigation | url → /library/labor-code (link 200) |  | library | ✅ |
| Гражданский кодекс РК (Общая часть) Сделки, договоры, сроки исковой да `library-law` | navigation | url → /library/civil-code-general (link 200) |  | library | ✅ |
| Гражданский кодекс РК (Особенная часть) Купля-продажа, аренда, подряд, `library-law` | navigation | url → /library/civil-code-special (link 200) |  | library | ✅ |
| Кодекс об административных правонарушениях РК Штрафы, административная `library-law` | navigation | url → /library/administrative-code (link 200) |  | library | ✅ |
| Закон «О защите прав потребителей» Возврат и обмен товара, гарантия, н `library-law` | navigation | url → /library/consumer-protection (link 200) |  | library | ✅ |
| Кодекс «О браке (супружестве) и семье» Брак и развод, алименты, раздел `library-law` | navigation | url → /library/marriage-family-code (link 200) |  | library | ✅ |
| Тестовый кодекс mxpc621s Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-9157412442 (link 200) |  | library | ✅ |
| Тестовый кодекс mxpc6mih Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-19dc4eb5bd (link 200) |  | library | ✅ |
| Тестовый кодекс mxpca5pu Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-a559550e54 (link 200) |  | library | ✅ |
| Тестовый кодекс mxpcijib Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-648c66be5f (link 200) |  | library | ✅ |
| Тестовый кодекс mxpdk2se Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-5de9a57580 (link 200) |  | library | ✅ |
| Тестовый кодекс mxpe9vhc Закон для проверки библиотеки. 3 фрагментов т `library-law` | navigation | url → /library/custom-cd3d0087a3 (link 200) |  | library | ✅ |
| Как работает | navigation | url → /#how (link 200) |  |  | ✅ |
| Библиотека законов | navigation | url → /library (link 200) |  |  | ✅ |
| Тарифы | navigation | url → /pricing (link 200) |  |  | ✅ |
| Условия использования | navigation | url → /terms (link 200) |  |  | ✅ |
| Конфиденциальность | navigation | url → /privacy (link 200) |  |  | ✅ |
| support@zannote.kz | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |

### `/library/labor-code` — Страница закона

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /library/labor-code#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Войти `nav-login` | navigation | url → /login (link 200) | GET /v1/auth/providers |  | ✅ |
| Регистрация `nav-register` | navigation | url → /register (link 200) | GET /v1/auth/providers |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Библиотека | navigation | url → /library (link 200) |  |  | ✅ |
| ← Все законы `law-back` | navigation | url → /library (link 200) |  | law-library | ✅ |
| оригинал на adilet.zan.kz | external-link | external: https://adilet.zan.kz/rus/docs/K1500000414 |  |  | ↗ external |
| Войти, чтобы задать вопрос по закону `law-add-login` | navigation | url → /login?next=%2Flibrary%2Flabor-code (link 200) | GET /v1/auth/providers |  | ✅ |
| Глава 9 | action | UI changed (1 DOM mutations) |  |  | ✅ |
| Статья 52. Расторжение трудового договора по инициативе работодателя | navigation | url → /library/labor-code#c-0 |  |  | ✅ |
| Статья 53. Расторжение трудового договора по инициативе работника | navigation | url → /library/labor-code#c-1 |  |  | ✅ |
| Найти в этом законе `law-find` | form-field | input (filled by form tests) |  | law-library | — |
| Скопировать ссылку: Глава 9 > Статья 52 `article-copy-link` | action | copied to clipboard |  |  | ✅ |
| Скопировать цитату: Глава 9 > Статья 52 `article-copy-cite` | action | copied to clipboard |  | law-library | ✅ |
| Скопировать ссылку: Глава 9 > Статья 53 `article-copy-link` | action | copied to clipboard |  |  | ✅ |
| Скопировать цитату: Глава 9 > Статья 53 `article-copy-cite` | action | copied to clipboard |  | law-library | ✅ |
| Как работает | navigation | url → /#how (link 200) |  |  | ✅ |
| Библиотека законов | navigation | url → /library (link 200) |  |  | ✅ |
| Тарифы | navigation | url → /pricing (link 200) |  |  | ✅ |
| Условия использования | navigation | url → /terms (link 200) |  |  | ✅ |
| Конфиденциальность | navigation | url → /privacy (link 200) |  |  | ✅ |
| support@zannote.kz | navigation | opens the mail app (mailto:support@zannote.kz) |  |  | ↗ external |

Tap targets under 24 px at 390 px: оригинал на adilet.zan.kz

### `/this-page-does-not-exist` — 404

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /this-page-does-not-exist#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| На главную | navigation | url → / (link 200) |  |  | ✅ |
| Мои блокноты | navigation | url → /login?next=%2Fapp (link 200) | GET /v1/auth/providers |  | ✅ |

### `/a/:slug` — Опубликованный ответ

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /a/:slug#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Задать свой вопрос | navigation | url → /register?utm_source=public_answer (link 200) | GET /v1/auth/providers |  | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |

### `/app` — Мои блокноты

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /app#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| А Аудит `user-menu` | action | UI changed (2 DOM mutations) |  | account | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Например: Трудовые споры `nb-title` | form-field | input (filled by form tests) |  | core, feedback, invite, library, mobile-review, prefs, review | — |
| Создать блокнот `nb-create` | form-submit | expected: browser blocks the empty form (1 required field) |  | core, feedback, invite, library, mobile-review, prefs, review | ✅ no-op by design |
| Аудит: трудовой договор 2 источника · владелец · создан 16 декабря 202 | navigation | url → /app/n/:id (link 200) | GET /v1/notebooks/:id/sources, GET /v1/notebooks/:id |  | ✅ |
| Переименовать `nb-rename` | action | UI changed (3 DOM mutations) |  |  | ✅ |
| Удалить `nb-delete` | action | UI changed (3 DOM mutations) |  |  | ✅ |
| Перейти на Pro `upgrade` | navigation | url → /billing/checkout?plan=pro (link 200) | GET /v1/billing/subscription | account | ✅ |

### `/app/n/:id` — Блокнот: вопросы

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /app/n/:id#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Все блокноты | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| А Аудит `user-menu` | action | UI changed (2 DOM mutations) |  | account | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| ← Все блокноты | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| Поделиться `nb-share` | action | API call | GET /v1/notebooks/:id/members, GET /v1/notebooks/:id/share-links | invite, prefs | ✅ |
| Переименовать `nb-rename` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить | action | UI changed (1 DOM mutations) |  |  | ✅ |
| Удалить Трудовой кодекс РК `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Трудовой договор № 17 `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Библиотека `tab-library` | action | expected: already selected |  |  | ✅ no-op by design |
| Ссылка `tab-adilet` | action | UI changed (6 DOM mutations) |  |  | ✅ |
| Файл `tab-file` | action | UI changed (6 DOM mutations) |  |  | ✅ |
| Текст `tab-text` | action | UI changed (6 DOM mutations) |  |  | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Добавить `library-add` | action | API call | POST /v1/notebooks/:id/sources/library, GET /v1/notebooks/:id/sources | library | ✅ |
| Вопросы по закону `mode-ask` | action | expected: already selected |  |  | ✅ no-op by design |
| Проверка договора `mode-review` | action | url → /app/n/:id?tab=review | GET /v1/notebooks/:id/reviews, GET /v1/notebooks/:id/reviews/:id | mobile-review, prefs, review | ✅ |
| Трудовой договор № 17, Фрагмент 1 `cite` | action | API call | GET /v1/notebooks/:id/chunks/:id | core | ✅ |
| ТК РК, Глава 9, Статья 53 `cite` | action | API call | GET /v1/notebooks/:id/chunks/:id | core | ✅ |
| Поделиться ответом | action | copied to clipboard | POST /v1/answers/:id/publish |  | ✅ |
| Скопировать `copy-answer` | action | copied to clipboard |  |  | ✅ |
| Например: можно ли уволить на больничном? `question` | form-field | input (filled by form tests) |  | core, feedback | — |
| Спросить `ask` | form-submit | expected: browser blocks the empty form (1 required field) |  | core, feedback | ✅ no-op by design |

Tap targets under 24 px at 390 px: Трудовой договор № 17, Фрагмент 1, ТК РК, Глава 9, Статья 53

### `/app/n/:id?tab=review&review=:id` — Блокнот: проверка договора

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /app/n/:id?tab=review&review=:id#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Все блокноты | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| А Аудит `user-menu` | action | UI changed (2 DOM mutations) |  | account | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| ← Все блокноты | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| Поделиться `nb-share` | action | API call | GET /v1/notebooks/:id/members, GET /v1/notebooks/:id/share-links | invite, prefs | ✅ |
| Переименовать `nb-rename` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить | action | UI changed (1 DOM mutations) |  |  | ✅ |
| Удалить Трудовой кодекс РК `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Трудовой договор № 17 `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Гражданский кодекс РК (Общая часть) `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Гражданский кодекс РК (Особенная часть) `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Кодекс об административных правонарушениях РК `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Закон «О защите прав потребителей» `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Кодекс «О браке (супружестве) и семье» `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpc621s `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpc6mih `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpca5pu `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpcijib `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpdk2se `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpe9vhc `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Библиотека `tab-library` | action | expected: already selected |  |  | ✅ no-op by design |
| Ссылка `tab-adilet` | action | UI changed (6 DOM mutations) |  |  | ✅ |
| Файл `tab-file` | action | UI changed (6 DOM mutations) |  |  | ✅ |
| Текст `tab-text` | action | UI changed (6 DOM mutations) |  |  | ✅ |
| Вопросы по закону `mode-ask` | action | url → /app/n/:id |  |  | ✅ |
| Проверка договора `mode-review` | action | expected: already selected |  | mobile-review, prefs, review | ✅ no-op by design |
| Трудовой кодекс РК Трудовой договор № 17 Гражданский кодекс РК (Общая  `review-source` | form-field | input (filled by form tests) |  | mobile-review, review | — |
| Проверить договор `review-start` | form-submit | url → /app/n/:id?tab=review&review=:id | POST /v1/notebooks/:id/reviews, GET /v1/notebooks/:id/reviews | mobile-review, review | ✅ |
| Сохранить отчёт в PDF `report-pdf` | action | print dialog |  | prefs | ✅ |
| Скопировать текстом `report-copy` | action | copied to clipboard |  |  | ✅ |
| ТК РК, Глава 9, Статья 53 `review-cite` | action | API call | GET /v1/notebooks/:id/chunks/:id | mobile-review, review | ✅ |

Tap targets under 24 px at 390 px: ТК РК, Глава 9, Статья 53

### `/app/account` — Аккаунт

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /app/account#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Мои блокноты | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| А Аудит `user-menu` | action | UI changed (2 DOM mutations) |  | account | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Профиль | navigation | url → /app/account#profile |  |  | ✅ |
| Вход и безопасность | navigation | url → /app/account#security |  |  | ✅ |
| Тариф и оплата | navigation | url → /app/account#billing |  |  | ✅ |
| Telegram | navigation | url → /app/account#telegram |  |  | ✅ |
| Оформление | navigation | url → /app/account#appearance |  |  | ✅ |
| Удаление аккаунта | navigation | url → /app/account#danger |  |  | ✅ |
| profile-name `profile-name` | form-field | input (filled by form tests) |  |  | — |
| div:nth-of-type(2) > input | form-field | disabled |  |  | — |
| Русский Қазақша | form-field | input (filled by form tests) |  |  | — |
| Сохранить `profile-save` | form-submit | disabled |  |  | — |
| pw-current `pw-current` | form-field | input (filled by form tests) |  |  | — |
| pw-new `pw-new` | form-field | input (filled by form tests) |  |  | — |
| pw-new2 `pw-new2` | form-field | input (filled by form tests) |  |  | — |
| Сменить пароль `pw-save` | form-submit | expected: browser blocks the empty form (3 required fields) |  |  | ✅ no-op by design |
| Выйти на всех других устройствах `logout-all` | action | skipped: destructive (covered by e2e) |  |  | ↷ e2e |
| Подключить Pro — 3 990 ₸ `checkout-pro` | action | url → /billing/checkout?plan=pro | POST /v1/billing/checkout, GET /v1/billing/subscription | landing | ✅ |
| Тариф «Команда» — 14 990 ₸ `checkout-team` | action | url → /billing/checkout?plan=team | POST /v1/billing/checkout, GET /v1/billing/subscription | account | ✅ |
| Сравнить тарифы | navigation | url → /pricing (link 200) |  |  | ✅ |
| Подключить Telegram `tg-connect` | action | new tab | POST /v1/telegram/link |  | ✅ |
| Светлая `theme-light` | action | UI changed (6 DOM mutations) |  | prefs | ✅ |
| Тёмная `theme-dark` | action | UI changed (8 DOM mutations) |  | prefs | ✅ |
| Авто `theme-system` | action | UI changed (8 DOM mutations) |  | prefs | ✅ |
| pref-snow `pref-snow` | form-field | input (filled by form tests) |  | prefs | — |
| pref-garland `pref-garland` | form-field | input (filled by form tests) |  | prefs | — |
| Удалить аккаунт `delete-account` | action | UI changed (1 DOM mutations) |  |  | ✅ |

### `/app/admin` — Админка (не админ)

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /app/admin#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Мои блокноты | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| А Аудит `user-menu` | action | UI changed (2 DOM mutations) |  | account | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Скопировать | action | copied to clipboard |  |  | ✅ |

### `/billing/checkout?plan=pro` — Оформление Pro

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /billing/checkout?plan=pro#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| А Аудит `user-menu` | action | UI changed (2 DOM mutations) |  | account | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| ← Все тарифы | navigation | url → /pricing (link 200) |  |  | ✅ |
| Pro 3 990 ₸ / мес `pick-pro` | action | expected: already selected |  |  | ✅ no-op by design |
| Команда 14 990 ₸ / мес `pick-team` | action | UI changed (24 DOM mutations) |  |  | ✅ |
| Подставить тестовую карту `fill-test-card` | action | UI changed (13 DOM mutations) |  | account | ✅ |
| 0000 0000 0000 0000 `cc-number` | form-field | input (filled by form tests) |  | account | — |
| ММ/ГГ `cc-exp` | form-field | input (filled by form tests) |  | account | — |
| 123 `cc-cvc` | form-field | input (filled by form tests) |  | account | — |
| AIGERIM SERIKOVA | form-field | input (filled by form tests) |  |  | — |
| Оплатить 3 990 ₸ `pay` | form-submit | expected: browser blocks the empty form (3 required fields) |  | account | ✅ no-op by design |
| условиями | navigation | url → /terms (link 200) |  |  | ✅ |

Tap targets under 24 px at 390 px: условиями

### `/billing/success` — Оплата прошла

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /billing/success#main | GET /v1/billing/subscription |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Настройки оформления `prefs-button` | action | API call | GET /v1/billing/subscription | prefs | ✅ |
| Перейти к блокнотам `to-notebooks` | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| Тариф и оплата | navigation | url → /app/account#billing (link 200) | GET /v1/billing/usage, GET /v1/billing/subscription |  | ✅ |

### `/join/:token` — Приглашение (уже участник)

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /app/n/:id#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Все блокноты | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| А Аудит `user-menu` | action | UI changed (2 DOM mutations) |  | account | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| ← Все блокноты | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| Поделиться `nb-share` | action | API call | GET /v1/notebooks/:id/members, GET /v1/notebooks/:id/share-links | invite, prefs | ✅ |
| Переименовать `nb-rename` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить | action | UI changed (1 DOM mutations) |  |  | ✅ |
| Удалить Трудовой кодекс РК `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Трудовой договор № 17 `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Гражданский кодекс РК (Общая часть) `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Гражданский кодекс РК (Особенная часть) `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Кодекс об административных правонарушениях РК `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Закон «О защите прав потребителей» `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Кодекс «О браке (супружестве) и семье» `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpc621s `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpc6mih `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpca5pu `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpcijib `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpdk2se `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Удалить Тестовый кодекс mxpe9vhc `src-delete` | action | UI changed (2 DOM mutations) |  |  | ✅ |
| Библиотека `tab-library` | action | expected: already selected |  |  | ✅ no-op by design |
| Ссылка `tab-adilet` | action | UI changed (6 DOM mutations) |  |  | ✅ |
| Файл `tab-file` | action | UI changed (6 DOM mutations) |  |  | ✅ |
| Текст `tab-text` | action | UI changed (6 DOM mutations) |  |  | ✅ |
| Вопросы по закону `mode-ask` | action | expected: already selected |  |  | ✅ no-op by design |
| Проверка договора `mode-review` | action | url → /app/n/:id?tab=review | GET /v1/notebooks/:id/reviews, GET /v1/notebooks/:id/reviews/:id | mobile-review, prefs, review | ✅ |
| Трудовой договор № 17, Фрагмент 1 `cite` | action | API call | GET /v1/notebooks/:id/chunks/:id | core | ✅ |
| ТК РК, Глава 9, Статья 53 `cite` | action | API call | GET /v1/notebooks/:id/chunks/:id | core | ✅ |
| Поделиться ответом | action | copied to clipboard | POST /v1/answers/:id/publish |  | ✅ |
| Скопировать `copy-answer` | action | copied to clipboard |  |  | ✅ |
| Например: можно ли уволить на больничном? `question` | form-field | input (filled by form tests) |  | core, feedback | — |
| Спросить `ask` | form-submit | expected: browser blocks the empty form (1 required field) |  | core, feedback | ✅ no-op by design |

Tap targets under 24 px at 390 px: Трудовой договор № 17, Фрагмент 1, ТК РК, Глава 9, Статья 53

### `/app/admin` — Админка (админ)

| Element | Kind | Observed effect of a click | Backend called | e2e coverage | Status |
|---|---|---|---|---|---|
| Перейти к содержанию | navigation | url → /app/admin#main |  |  | ✅ |
| ZanNote, на главную | navigation | url → / (link 200) |  |  | ✅ |
| Библиотека `nav-library` | navigation | url → /library (link 200) |  |  | ✅ |
| Мои блокноты | navigation | url → /app (link 200) | GET /v1/notebooks, GET /v1/billing/usage |  | ✅ |
| А Аудит `user-menu` | action | UI changed (2 DOM mutations) |  | account | ✅ |
| Настройки оформления `prefs-button` | action | UI changed (4 DOM mutations) |  | prefs | ✅ |
| Статистика `admin-tab-stats` | action | expected: already selected |  |  | ✅ no-op by design |
| Тексты главной `admin-tab-landing` | action | API call |  | admin | ✅ |
| Тарифы `admin-tab-plans` | action | API call |  | admin | ✅ |
| Библиотека законов `admin-tab-library` | action | API call | GET /v1/admin/library | admin | ✅ |
