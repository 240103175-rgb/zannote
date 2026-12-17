/** #364: one review screen, one set of counters, the law panel and the decision controls. [ru, kk, en] */
export const review3 = {
  // counters: every number comes from the server's `stats`
  "rs.summary": [
    "Пунктов в договоре: {clauses} · замечаний: {issues} (пунктов с нарушением: {conflict}, отсутствующих условий: {missing}) · решено {decided} из {issues}",
    "Шарттағы тармақтар: {clauses} · ескертулер: {issues} (бұзушылығы бар тармақтар: {conflict}, жетіспейтін талаптар: {missing}) · {issues} ішінен {decided} шешілді",
    "Clauses in the contract: {clauses} · issues: {issues} (clauses in conflict: {conflict}, missing provisions: {missing}) · {decided} of {issues} decided",
  ],
  "rs.legend": [
    "Пунктов в договоре: {clauses}, проверено: {checked}. Замечание — пункт с риском или отсутствующее условие; всего находок: {findings}.",
    "Шарттағы тармақтар: {clauses}, тексерілді: {checked}. Ескерту — тәуекелі бар тармақ немесе жетіспейтін талап; барлық табылғаны: {findings}.",
    "Clauses in the contract: {clauses}, checked: {checked}. An issue is a risky clause or a missing provision; findings in total: {findings}.",
  ],
  "rs.ovConflict": ["Пункты с нарушением", "Бұзушылығы бар тармақтар", "Clauses in conflict"],
  "rs.reviews": ["Проверки договоров в этом блокноте", "Осы блокноттағы шарт тексерулері", "Contract reviews in this notebook"],
  "rs.opening": ["Проверка готова — открываем студию…", "Тексеру дайын — студия ашылуда…", "The review is ready — opening the studio…"],
  "rs.studioNote": [
    "Результаты, правки, комментарии и история каждой проверки открываются в студии договора.",
    "Әр тексерудің нәтижелері, түзетулері, пікірлері мен тарихы шарт студиясында ашылады.",
    "Each review's results, corrections, comments and history open in the contract studio.",
  ],
  "rs.running": ["Идёт проверка", "Тексеру жүріп жатыр", "Checking"],
  "rs.failed": ["Не завершилась", "Аяқталмады", "Did not finish"],

  // decision controls
  "dc.group": ["Решение по замечанию", "Ескерту бойынша шешім", "Decision on this issue"],
  "dc.accept.tip": ["Принять предложенную правку в итоговый текст", "Ұсынылған түзетуді қорытынды мәтінге қабылдау", "Accept the suggested wording into the final text"],
  "dc.edit.tip": ["Изменить текст пункта своими словами", "Тармақ мәтінін өз сөзіңізбен өзгерту", "Rewrite the clause in your own words"],
  "dc.reject.tip": ["Отклонить замечание, можно указать причину", "Ескертуді қабылдамау, себебін көрсетуге болады", "Reject the issue, optionally with a reason"],
  "dc.defer.tip": ["Отложить решение на потом", "Шешімді кейінге қалдыру", "Decide later"],
  "dc.verify.tip": ["Отметить, что нужна проверка юриста", "Заңгердің тексеруі керек деп белгілеу", "Mark as needing a lawyer's check"],
  "dc.reopen.tip": ["Вернуть замечание в работу", "Ескертуді қайта жұмысқа алу", "Reopen the issue"],
  "dc.comment": ["Комментарий", "Пікір", "Comment"],
  "dc.comment.tip": ["Добавить комментарий к этому пункту", "Осы тармаққа пікір қосу", "Comment on this clause"],
  "dc.saving": ["Сохраняем…", "Сақталуда…", "Saving…"],

  // the law panel
  "lp.title": ["Норма закона", "Заң нормасы", "The legal provision"],
  "lp.collapse": ["Свернуть норму", "Норманы жию", "Collapse the provision"],
  "lp.expand": ["Развернуть норму", "Норманы ашу", "Expand the provision"],
  "lp.close": ["Закрыть норму", "Норманы жабу", "Close the provision"],
  "lp.loading": ["Загружаем статью…", "Бап жүктелуде…", "Loading the article…"],
  "lp.cited": ["Цитируемый пункт", "Дәйексөз келтірілген тармақ", "Cited paragraph"],
  "lp.verified": [
    "Цитата найдена в сохранённом тексте закона",
    "Дәйексөз заңның сақталған мәтінінен табылды",
    "The citation was found in the stored text of the law",
  ],
  "lp.provenance": ["Откуда текст", "Мәтін қайдан", "Where the text comes from"],
  "lp.addedNb": ["Добавлен в блокнот: {date}", "Блокнотқа қосылды: {date}", "Added to the notebook: {date}"],
  "lp.synced": ["Текст загружен в ZanNote: {date}", "Мәтін ZanNote-қа жүктелді: {date}", "Text loaded into ZanNote: {date}"],
  "lp.notEffective": [
    "Это даты загрузки в ZanNote, а не даты вступления закона в силу.",
    "Бұл ZanNote-қа жүктелген күндер, заңның күшіне енген күні емес.",
    "These are the dates the text was loaded into ZanNote, not the law's effective date.",
  ],
  "lp.effective": ["Вступил в силу: {date}", "Күшіне енді: {date}", "In force since: {date}"],
  "lp.effectiveUnknown": ["Дата вступления в силу: не указана", "Күшіне енген күні: көрсетілмеген", "Effective date: not recorded"],
  "lp.status": ["Статус акта: {status}", "Актінің мәртебесі: {status}", "Status of the act: {status}"],
  "lp.checked": [
    "Сведения сверены с официальным источником {date}",
    "Мәліметтер ресми дереккөзбен {date} салыстырылды",
    "Details checked against the official source on {date}",
  ],
  "lp.notChecked": [
    "Сведения об акте ещё не сверялись с официальным источником",
    "Акт туралы мәліметтер ресми дереккөзбен әлі салыстырылмаған",
    "The act's details have not been checked against the official source yet",
  ],
  "lp.userDoc": [
    "Документ добавлен пользователем: его юридический статус ZanNote не проверяет.",
    "Құжатты пайдаланушы қосқан: ZanNote оның заңдық мәртебесін тексермейді.",
    "Added by a user: ZanNote does not check its legal status.",
  ],
  "lp.openLibrary": ["Открыть закон в библиотеке", "Заңды кітапханада ашу", "Open the law in the library"],
} as const;
