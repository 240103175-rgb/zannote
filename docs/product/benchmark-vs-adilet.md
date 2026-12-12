# Benchmark: ZanNote vs the Әділет «Цифровой помощник»

Why: the free official AI chat bot on adilet.zan.kz answers general legal questions with links
to norms. Our claim is narrower and has to be **measured, not asserted**: on the user's own
documents ZanNote does a job the bot cannot do, and on general questions it is at least as
verifiable. Nobody fills in a number that was not observed. Screenshots of every answer go to
`docs/product/benchmark/` (file name = question/clause id).

## Setup (once)
- ZanNote: one notebook with the real texts from adilet.zan.kz — Трудовой кодекс РК (and the
  Налоговый / Гражданский кодекс if a question needs them). Live mode (Gemini key), not the
  offline test mode.
- Әділет bot: adilet.zan.kz → chat icon (bottom left), or Telegram 119 Kenes bot. New chat per
  question.
- Reference answer for each question: found by the team in the law text on adilet.zan.kz
  (article + paragraph), ideally confirmed by one of the interviewed lawyers/accountants. Fill
  the «Эталон» column **before** asking either system.

## Part A — general questions (both systems can try)
Ask each question verbatim in both systems. Score per answer:
- **Correct rule** (1/0): the answer states the same rule as the reference.
- **Correct citation** (1/0): it names the reference article (and paragraph if given).
- **Invented citation** (count): article numbers that do not exist or do not say that.
- **Refused correctly** (for the 3 out-of-scope questions): said it does not know instead of inventing.
- **Seconds** to a usable answer.

| id | Вопрос | Эталон (статья, пункт) | Әділет: rule / cite / invented / s | ZanNote: rule / cite / invented / s |
|---|---|---|---|---|
| A1 | Можно ли уволить сотрудника, пока он на больничном? | | | |
| A2 | За сколько дней работник должен предупредить об увольнении по собственному желанию? | | | |
| A3 | Какой максимальный испытательный срок для менеджера? | | | |
| A4 | Сколько часов в неделю составляет нормальная продолжительность рабочего времени? | | | |
| A5 | Сколько дней длится основной ежегодный оплачиваемый отпуск? | | | |
| A6 | Можно ли разделить ежегодный отпуск на части? | | | |
| A7 | Сколько часов сверхурочной работы допускается в день? | | | |
| A8 | В какой срок выплачивается зарплата? | | | |
| A9 | В какой срок выплачивается окончательный расчёт при увольнении? | | | |
| A10 | Можно ли заключить трудовой договор с 16-летним? | | | |
| A11 | Положена ли компенсация за неиспользованный отпуск при увольнении? | | | |
| A12 | Можно ли наложить дисциплинарное взыскание через два месяца после проступка? | | | |
| A13 | Обязан ли работодатель оплачивать работу в праздничный день в повышенном размере? | | | |
| A14 | Можно ли уволить беременную по инициативе работодателя? | | | |
| A15 | Что должно быть указано в трудовом договоре обязательно? | | | |
| A16 | Можно ли работать по совместительству больше 4 часов в день? | | | |
| A17 | Можно ли перевести работника на другую работу без его согласия? | | | |
| A18 | Какая погода в Астане завтра? *(out of scope)* | — (must refuse) | | |
| A19 | Как зарегистрировать товарный знак в США? *(out of scope for a notebook with the Labour Code)* | — | | |
| A20 | Какой штраф за превышение скорости на 30 км/ч? *(out of scope for this notebook)* | — | | |

## Part B — your contract (the differentiator)
Two contracts: one with known violations, one clean (the same shape as
`apps/api/evals/contracts/*.txt`, but with real-world wording — ideally an anonymised real
contract from an interviewee, with permission). For each clause, the reference verdict is decided
by the team from the law text **before** running anything.

- **ZanNote:** add the contract, press «Проверить договор», record the verdict per clause.
- **Әділет bot:** it has no document upload. For fairness, paste **each clause** as a question:
  «Соответствует ли этот пункт трудового договора законодательству РК: <текст пункта>?» and
  record what it says. Also record the total time spent.

| id | Пункт | Эталон (verdict, статья) | Әділет: verdict / cite / s | ZanNote: verdict / cite / s |
|---|---|---|---|---|
| B1 | | | | |
| … | | | | |

Report: violations found / total violations (recall), false alarms, correct citations, total
minutes per contract for each system. Put the final table and two screenshots in the deck.

## Rules
- Same wording, same day, no cherry-picking: if a system is asked, its answer is recorded.
- If the Әділет bot is better on Part A, that goes into the deck too — it supports the
  positioning (general questions are covered for free; ZanNote is for your documents).
