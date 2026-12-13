# gstack `/office-hours` — ZanNote

| | |
|---|---|
| Skill | [`garrytan/gstack`](https://github.com/garrytan/gstack) `office-hours` @ `87de8cc` (pinned in `.claude/skills.lock.yaml`), startup mode, Phase 2A diagnostic → Phase 3 premises → Phase 4 alternatives |
| Run | 13.12.2026, Claude Code (agent session) |
| Input | `docs/specs/PRD.md` v0.4, `docs/product/competitive-teardown.md`, `anti-wrapper.md`, `cusdev-log.md`, the running product |
| Honest timing note | The brief asks for gstack **before** code. This run happened after V1 was built (repo history from 11.12). The founder answers below are taken from what the repo actually shows, not from a live founder; where the repo shows no evidence, the answer is recorded as "no evidence". Re-run interactively with the Product lead before the defense and append the transcript. |

## Product stage → question routing
The product is live in test mode with **0 logged interviews and 0 external users** (`cusdev-log.md`
rows P01–P15 empty, `docs/product/README.md` "0 / 15"). gstack routing for a product without users:
**Q1 Demand reality, Q2 Status quo, Q3 Desperate specificity**, then premises and alternatives.

## Q1 — Demand reality
> "What's the strongest evidence you have that someone actually wants this — would be upset if it disappeared tomorrow?"

**Answer from the repo:** none yet. The demand case rests on desk research: a free state bot on
adilet.zan.kz answers general questions (so Q&A alone is "as good as free"), and the team's
inference that SME accountants/HR check contracts against the Labour Code by hand.

**Pushback (gstack red flags hit):** "People would want…" is hypothetical. The repo contains a
pricing page, checkout, Telegram bot, dark theme and a New Year garland, but not one quote from a
person who checked a contract last month. *The strongest evidence you can collect this week is a
user who sends you a real contract and asks what's wrong with it.*

**Two-sentence version (edited):** *ZanNote checks your employment contract against the Labour
Code clause by clause and underlines what breaks the law, with the exact article one click away.
Proof: ☐ (to be filled by the first 5 interviews — none yet).*

## Q2 — Status quo
> "What are your users doing right now to solve this — even badly? What does it cost?"

**From the teardown:** (a) a lawyer reviews the contract (1–2 h, paid), (b) the accountant/HR
compares by hand against adilet.zan.kz, (c) PRG «Параграф» subscription (price ☐ unknown),
(d) pasting into ChatGPT. **Gap:** the cost of (a)–(c) in tenge and hours is not measured. That
number *is* the pricing argument for 3 990 ₸/month. Interview question 11a–11d exists in
`cusdev-script.md`; it has not been asked.

## Q3 — Desperate specificity
> "Name the actual human who needs this most. What gets them fired?"

**From the PRD:** "in-house accountants / HR / lawyers at SMEs in Almaty & Astana". gstack flags
this as a *category, not a person*. Sharpened hypothesis to test: **the HR specialist of a 20–100
person ТОО who issues employment contracts from an old template and gets fined by the labour
inspection (ГИТ) for a probation period over 3 months or a 48-hour week.** The consequence
(a fine with the company's name on it) is what gets them in trouble. Unverified until someone
with that title confirms it in an interview.

## Phase 3 — Premises (as stated, with status)
1. Employment contracts in KZ SMEs often contain clauses that contradict the Labour Code. **Unverified** (no sample of real contracts yet; `evals/contracts/` are team-written).
2. The person issuing them cannot cheaply tell which ones. **Unverified.**
3. A clause-level finding with the exact article is trusted more than a chatbot paragraph. **Partly supported** by the anti-wrapper argument; the side-by-side table in `anti-wrapper.md` is empty.
4. They will pay 3 990 ₸/month. **Unverified** — H3 kill gate (0 LOIs after 30 contacts) has not started.

## Phase 4 — Alternatives considered
| Option | What it is | Verdict |
|---|---|---|
| A. Keep Q&A as the core | NotebookLM for KZ law | Rejected in PRD v0.4: competes with a free state bot |
| **B. Contract check as the core (current)** | Upload contract → clause verdicts + articles | **Keep**: the one job the state bot cannot do (no uploads) |
| C. Template service | Sell clean contract templates | Smaller, but liability for drafting; already cut in PRD §4 |
| D. Concierge first | Team checks 5 real contracts by hand in Telegram, then compares with ZanNote's output | **Do this week** — it is the cheapest demand test and produces the real contracts the eval set lacks |

## Assignment (the one thing before the next commit of features)
1. Get **5 real (anonymised) employment contracts** from 5 HR/accountants via the concierge pilot (`concierge-pilot.md`). Run ZanNote on each; record what it found vs. what a lawyer found.
2. Ask every interviewee Q2 in money: *"Сколько стоила последняя проверка договора и кто её делал?"*
3. **Feature freeze** until the first 5 interviews are logged (see `ceo-review.md`).

## What we cut or changed because of this run
| Change | Where |
|---|---|
| ICP sharpened from "SME accountants/HR/lawyers" to the HR specialist issuing employment contracts at a 20–100 person ТОО (hypothesis to test) | `PRD.md` §2 (v0.5) |
| Concierge pilot re-scoped to collecting and checking real contracts (doubles as the live eval set) | `concierge-pilot.md` |
| Feature work frozen in favour of evidence collection | `ceo-review.md`, `docs/DEFENSE_CHECKLIST.ru.md` |
