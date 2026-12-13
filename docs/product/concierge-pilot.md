# Concierge / Wizard-of-Oz pilot — 5 real users

Before automating a workflow, deliver the outcome by hand in Telegram:
1. The user sends a real question (and optionally their contract PDF) in a private Telegram chat.
2. A team member finds the answer on adilet.zan.kz, writes it with **article/paragraph references
   and pasted excerpts**, and replies within 2 business hours. Log the time spent.
3. Day 3 and day 7: ask what they did with the answer, whether they verified it, and whether they
   would forward it to a colleague (and ask them to).

| User | Role | Questions handled | Our time / answer | Verified? | Forwarded? | What broke | What they valued |
|---|---|---|---|---|---|---|---|
| C1 | | | | | | | |
| C2 | | | | | | | |
| C3 | | | | | | | |
| C4 | | | | | | | |
| C5 | | | | | | | |

**Re-scoped 13.12 (gstack `/office-hours` assignment):** the first request to each pilot user is a
real employment contract (anonymised, with permission). Check it by hand against the Labour Code,
then run ZanNote's «Проверить договор» on the same text and log both results — this doubles as the
live contract eval set (`apps/api/evals/contracts/live/`).

Output: which answer format they trusted (quote + link vs paraphrase), which laws came up
most often (decides which codes we pre-load), and whether contract upload mattered.
