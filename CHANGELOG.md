# Changelog

Public, user-facing. Every entry links the feedback that triggered it and the issue/PR that
shipped it. Iteration-cycle entries record **feedback time → ship time** (target < 24 h).

## [Unreleased]
### Added
- **История вопросов целиком** (#367): если в блокноте больше 20 ответов, вверху ленты появляется
  «Показать более ранние вопросы» — предыдущие 20 добавляются сверху, а читатель остаётся на том же
  ответе. API отдаёт ответы страницами (`before`, `has_more`) без повторов и пропусков.
- **«Повторить» для документа, который не обработался** (#365): кнопка под ошибкой и тот же пункт
  в меню «⋯» (для редакторов) снова ставит документ в очередь. Если повтор или удаление документа не
  удались, появляется сообщение — действие больше не пропадает молча.
- **Отчёт для защиты** (#305): `docs/REQUIREMENTS_TRACEABILITY.md` — каждое требование со
  статусом и доказательством; `docs/qa/FINAL_PRODUCT_VERIFICATION.md` — итоговая проверка 16.12
  (151 тест API, 74 web, 31 e2e, реальный сценарий на проде) и честный список ограничений.
- **Новая главная** (#301): изумрудная палитра (обсидиан, лесной чёрный, глубокий изумруд, фарфор),
  крупная редакционная типографика, пять «парящих» панелей в первом экране — каждая открывает
  настоящий раздел (законы, анализ договора, вопросы к документам, сохранённые статьи, кабинет).
  Плавный вход, лёгкий параллакс за курсором, появление блоков при прокрутке; при «уменьшить
  движение» анимаций нет, и ничего не скрывается. Тёмная тема стала глубже (лесной чёрный).
- **Сохранённые статьи** (#294): у каждой статьи в библиотеке кнопка «☆ Сохранить». Раздел
  «Сохранённые статьи» собирает их по законам, к каждой можно добавить заметку; «Убрать» можно
  отменить кнопкой «Вернуть». Последние сохранённые видны на главной кабинета и в окне Ctrl+K.
  Текст статьи сервер берёт из библиотеки, а не из браузера; чужие закладки недоступны.
- **Кнопки тарифов** (#292): «Перейти на Pro» больше не ведёт в тупик — страница оплаты сама
  открывает защищённую страницу Polar. Если оплата на сервере не подключена, сайт прямо говорит
  об этом (тариф не меняется, деньги не списываются), а не падает с ошибкой.
- **Главная кабинета** (#290): блок «Требует внимания» — неразобранные нарушения и пункты без
  нормы из последней проверки каждого договора; клик открывает проверку сразу на этом пункте, с
  фильтром «Не разобраны». Решение по пункту убирает его с главной. Рядом — «Последние действия»
  (вопросы, документы, проверки во всех блокнотах) и сводка: сколько блокнотов, документов,
  вопросов и проверок. Только ваши блокноты, удалённые не показываются.
- **Воронка в админке** (#284): сколько людей пришло по каждой ссылке (`?utm_source=…`), сколько
  зарегистрировалось, получило первый результат и вернулось через 7 дней. Считаем только первый
  заход браузера по случайному номеру, без IP и личных данных; команда и роботы не учитываются.
- **Поиск по всему ZanNote — Ctrl+K / ⌘K** (#275): одно окно на любой странице (или кнопка «Поиск»
  в шапке). Ищет ваши блокноты, документы, вопросы и проверки договоров — только там, где вы
  участник, — и статьи законов из библиотеки. Управление с клавиатуры, совпадения подсвечены,
  недавние поиски хранятся на этом устройстве и очищаются одной кнопкой. Найденный вопрос открывает
  блокнот прямо на ответе. Гостю доступны статьи законов и действия.
- **Решения по пунктам в проверке договора** (#273): у каждого пункта есть «Принять» (исправить),
  «Отклонить» (не важно), «Вернуть» и личная заметка. Всё сохраняется на сервере: видно после
  перезагрузки и соавторам блокнота. Фильтры по вердикту и по решению, со счётчиками, хранятся в
  адресе страницы. В отчёт при копировании попадают решение и заметка.
- **Аудит всех кнопок** (`docs/qa/INTERACTION_AUDIT.md`, #269): скрипт нажимает каждый из 389
  интерактивных элементов на 21 странице на ширинах 1280/768/390 и записывает, что произошло.
  Сломанных элементов — 0, горизонтальной прокрутки — 0.
- **Библиотека законов как отдельный раздел** (`/library`, #270): каталог, страница закона с
  оглавлением по главам и статьям, поиск по номеру статьи («ст. 68», «68-бап») или по словам с
  подсветкой, поиск внутри закона, ссылка и цитата на статью одной кнопкой, «Задать вопрос по
  закону» добавляет его в блокнот. Работает без adilet и без квоты Gemini — текст хранится у нас.
- **Админка** (`/app/admin`, #265): статистика (только числа), тексты главной, цены и лимиты
  тарифов, библиотека законов (добавить по ссылке adilet или текстом, переименовать, скрыть) —
  меняются на сайте, без кода и выкладки. Доступ только аккаунтам из `ZN_ADMINS` в настройках сервера.
- **«Как переписать» в проверке договора** (#263): к каждому пункту, который противоречит закону,
  ИИ предлагает новую редакцию пункта по найденной норме, с кнопкой «Скопировать». Правка
  приходит в том же запросе к модели, что и вердикт, — квота Gemini не тратится дополнительно.
- **Проверка договора начинается с библиотеки** (#242): если в блокноте нет закона, одна кнопка
  «Добавить законы из библиотеки» добавляет готовые законы, а договор остаётся выбранным.
- **Повторный вопрос не тратит квоту Gemini** (#255): тот же вопрос в том же блокноте получает
  сохранённый ответ с теми же ссылками, если документы с тех пор не менялись.
- `prod-smoke` проверяет настоящую проверку договора по Трудовому кодексу (#244).
- Аудит продукта: что работает, что частично, что не сделано — `docs/audit/PRODUCT_AUDIT.md` (#261).
### Fixed
- **Удалённое стирается по-настоящему** (#339): блокнот из корзины через 30 дней удаляется из базы
  окончательно — со всеми документами, вопросами, ответами и проверками. Блокноты удалённого
  аккаунта стираются в течение часа, его сохранённые статьи с заметками и доступ к чужим блокнотам —
  сразу. Политика конфиденциальности говорит об этом прямо.
- **Безопасность загрузки по ссылке** (#332): каждый адрес в цепочке переадресаций проходит ту же
  проверку, что и первый; цепочка ограничена пятью переходами; слишком большой документ
  обрывается во время скачивания, а не после.
- **Вопрос не теряется при перегрузке Gemini** (#307): если модель не ответила, ZanNote через
  пару секунд спрашивает ещё раз — когда вторая попытка успевает уложиться в 60 с. Если ответа
  так и нет, вопрос не списывается с месячного лимита, и об этом сказано под ответом (и в Telegram).
- **Проверка договора переспрашивает ИИ, если тот был перегружен** (#303): пункты без ответа
  проверяются ещё до двух раз после паузы, а не остаются сразу «не проверен». Обрыв связи с ИИ
  больше не прерывает всю проверку. В отчёте видно, сколько пунктов проверено на самом деле:
  «проверено пунктов: 3 из 6».
- **Меньше пунктов «не проверен»** (#288): ответ Gemini обрывался через 5 секунд; теперь основная
  модель получает до 12 секунд, запасная до 15, и вместе они укладываются в лимит сервера.
- **Проверка договора не теряет нужную статью, когда у Gemini кончился лимит** (#286): поиск по словам
  теперь ставит редкие юридические слова выше частых вроде «работник» и понимает бытовые («уволить»,
  «больничный»). На полном Трудовом кодексе без поиска по смыслу нужная статья попадала в первые 10
  в 4 случаях из 15, теперь в 14. Если основная модель перегружена, пункт проверяет запасная.
- На телефоне ссылки и кнопки-ссылки (шапка, подвал, «Переименовать», «Удалить», «← назад»,
  «Забыли пароль?», крестик источника, действия под ответом) стали не меньше 24 px (#269).
- Закон, добавленный админом текстом, больше не выбирается в проверке договора вместо самого
  договора (#270).
- **Проверка договора не зависает на квоте и не называет нарушение «соответствует»** (#246):
  строже правило вердикта; на проде 5 пунктов проверяются за 13–14 с вместо 471 с; если модель
  недоступна для всех пунктов, проверка завершается ошибкой и не списывается с лимита.
- Проверка берёт 10 фрагментов закона на пункт вместо 5 (#248).
- Фильтр частых слов в полнотекстовом поиске (#250) откачен (#254) — вернётся после проверки на проде.
- **Библиотека законов** (#222): Трудовой кодекс и закон «О защите прав потребителей» уже
  разбиты на статьи и проиндексированы. В блокнот добавляются одной кнопкой меньше чем за секунду —
  без поиска ссылки и без ожидания adilet. Остальные кодексы (ГК, КоАП, о браке и семье) включаются
  настройкой `ZN_LIBRARY_SEED`, когда у ключа Gemini будет платная квота (#232).
### Fixed
- **Ссылки adilet снова загружаются** (#230): новый adilet.zan.kz стал JS-приложением без текста
  закона в HTML; текст берётся с old.adilet.zan.kz по тому же пути, ссылка для пользователя прежняя.
- **Сайт не падает, когда кончается квота эмбеддингов Gemini** (#238): документ сохраняется и
  ищется по словам сразу, векторы досчитываются в фоне; вопрос без эмбеддинга отвечается по
  полнотекстовому поиску — со ссылками на статьи, как обычно.
- Поиск по словам больше не тонет в вопросительных словах («сколько», «можно», «ли»…), берёт
  12 фрагментов вместо 8 (#236) — на проде вопрос про длительность отпуска теперь находит ст. 88 ТК.
- Загрузка библиотеки не отнимает квоту у пользователей (паузы между пачками, #232) и
  перезапускается после рестарта воркера (#236); в логах видно, почему ответ отклонён (#234).
- Live answers on prod (#208, #213, #215, #218, #220): Gemini key rotated, calls routed through a
  relay (Google blocks Yandex Cloud egress), answer model moved off the retired gemini-2.5-flash;
  a provider refusal now shows «сервис недоступен» instead of a 500.
- **Оформление**: ⚙ in the header and an «Оформление» section in the account — light / dark / auto
  theme (applied before first paint, no white flash), snow and garland on/off in the New Year
  season. Remembered in this browser only.
- **Dark theme** across the landing, auth, notebooks, contract review, checkout and account.
- **Copy an answer** with its article references in one click; **save a contract review as PDF**
  (clean print layout with only the report) or copy it as text; `/` jumps to the question box.
### Fixed
- A contract review that fails (model outage) or never finishes (worker killed) no longer
  uses up one of your monthly reviews, and a stuck review stops spinning after 45 minutes with a
  clear message instead of «идёт проверка» forever. Found by the gstack `/plan-eng-review` pass.
- On a phone, tapping an article link in a contract review or an answer now scrolls to the
  highlighted article, and «Закрыть» brings you back to the clause you were reading. Before, the
  article opened at the very bottom of the page and the tap looked like it did nothing.
  Found by the gstack `/plan-design-review` pass.
- Contract review now defaults to the most recently added document (the contract), not the
  first one that finished processing.
- Production CSP allowed fonts only from Google, but the fonts are self-hosted (`font-src 'self'`).
- **Accounts**: sign up and sign in with email and password (no Google account needed), profile
  (name, answer language), change or set a password, «выйти на всех устройствах», delete account.
  A user menu in every header: notebooks, account, plan, sign out.
- **Plans that actually switch**: pricing page with FAQ, checkout for Pro/Team (test mode: card
  4242 4242 4242 4242, nothing is charged), success page, usage meters, payment history,
  cancel at the end of the paid period and resume. Guests who pick a plan sign up and land on
  checkout.
- **Team work in a notebook**: «Поделиться» creates invite links (reader/editor), shows members,
  revokes links and removes members; members can leave a notebook. Notebooks can be renamed and
  deleted from the list and from the notebook; sources can be deleted.
- Terms of use, privacy policy and a 404 page.
- **New design — "a lawyer's desk"**: the landing shows your contract as a real sheet of paper on
  a lamp-green desk, marked up the way a meticulous lawyer does it: red-pen circles around what
  breaks the law, margin notes in handwriting with the article, a blue «ТЕКСЕРІЛДІ / ПРОВЕРЕНО»
  stamp; the norms lie next to it as index cards with a highlighter (hover a note → its card
  lifts). One drawing animation on load. Literata (headings, documents), Onest (UI) and Caveat
  (the pen), self-hosted with Kazakh glyphs. The app uses the same palette.
- **Contract review («Проверить договор»)**: add a law and your contract, and ZanNote checks every
  clause — «противоречит закону» / «соответствует» / «нормы в блокноте нет» — with the violating
  words underlined and the norm highlighted. Free: 3 reviews a month. Trigger: competitive
  research found a free official AI chat bot on adilet.zan.kz for general questions, so ZanNote
  focuses on the user's own documents (PRD v0.4).
- Notebooks over Kazakhstan laws (adilet.zan.kz links, PDF, DOCX, pasted text).
- Answers where every sentence cites the exact article/paragraph; clicking the citation opens the
  highlighted text. Questions outside your sources are refused instead of guessed.
- Sharing notebooks with viewer/editor roles; public links to verified answers.
- Telegram bot: ask your latest notebook from Telegram.
- Pricing: Free / Pro / Team.

<!-- Iteration template
## YYYY-MM-DD — <title> (iteration N)
- Feedback: <who/what, link to log or analytics> at HH:MM
- Shipped: #<issue> / PR #<n> at HH:MM next day (Δ = Xh)
- Announced to users: <Telegram channel post link>
-->
