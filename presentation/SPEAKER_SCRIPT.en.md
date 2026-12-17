# Defense script: 4 speakers, ≈ 6:35 + Q&A

Slides: `presentation/final_presentation.en.pdf`, source `presentation/deck/deck.en.html`. English copy of [`SPEAKER_SCRIPT.ru.md`](SPEAKER_SCRIPT.ru.md). The order follows Part A strictly: product → architecture and AI process → one-feature demo → infrastructure and load.

**Speaker names.**
- Every slide shows its speaker number in the top right corner.
- Roles stand in for names for now. To show real names, edit the `SPEAKERS` map at the end of `deck.en.html` and rebuild the PDF:
  ```bash
  cd presentation/deck && node build.mjs deck.en.html final_presentation.en.pdf
  ```

**Rule.** We talk only about what we did, and only about what the repository confirms. We invent nothing. If asked about something that is not on a slide, we answer honestly, using the cheat sheet at the end.

| Speaker | Role | Slides | Time |
|---|---|---|---|
| 1 | Product & Growth | 0–3, 11 | ≈ 2:05 |
| 2 | Full-Stack & API | 4, 7, 8 | ≈ 1:50 |
| 3 | AI & Agents | 5, 6 | ≈ 1:15 |
| 4 | Platform & SRE | 9, 10 | ≈ 1:25 |
| | **Total** | 12 slides | **≈ 6:35** |

Speaking order: 1 → 2 → 3 → 2 → 4 → 1. If the demo runs long, speaker 2 cuts slide 8 to one sentence.

---

## Speaker 1 — Product & Growth

**Slide 0 · Title (10 s).** "Hello! We are the ZanNote team. ZanNote reviews contracts against Kazakhstan law, and every finding links to a specific article. There are four of us, and each will present their part."

**Slide 1 · Origin (25 s).** "On 11 December we started with a notebook for laws: laws from adilet and answers with citations. The next day we found that adilet already offers a free government AI assistant for general questions. After the gstack CEO review in SCOPE REDUCTION mode, we chose one workflow where a general assistant does not help: reviewing your own contract. Today every clause gets a finding and an article of the law, followed by decisions, versions and export."

**Slide 2 · How we validated (40 s).** "We tested our hypotheses in three ways. First, gstack: four reviews. Office hours and the CEO review narrowed the product; the design and eng reviews found real bugs, which we fixed through failing tests. Second, Mom Test interviews with people who review contracts themselves: an accountant, a commercial director and others. The accountant said: 'I read it myself and passed it to the lawyer.' The commercial director: 'It takes a very long time.' Takeaway: review ends up with a lawyer and costs time. Third, AI-era experiments: the anti-wrapper test showed that from step six of working with a contract a plain chat cannot cope; a benchmark on 32 contracts; and a live pricing page with Polar checkout."

**Slide 3 · Results (40 s).** "We took the metrics from prod read-only, excluding team, test and course accounts. 30 visits, 6 sign-ups, 4 got a result, 2 reviewed a contract. So 67 percent of sign-ups reached a result. In the benchmark all 37 citations exist: no invented articles. Precision is 0.87, recall 0.81. And speed: feedback reached prod in 38 minutes, one hour, and just under two hours, with tests. Over to architecture."

## Speaker 2 — Full-Stack & API

**Slide 4 · Architecture (30 s).** "The core principle is cite or refuse. Next.js and FastAPI are bound by an OpenAPI contract with 105 operations; the client is generated, and CI fails on drift. Search works on articles and paragraphs: vector plus full-text, then a citation validator. In a contract review, hours and amounts are computed by code, and Gemini only assesses. If the LLM is unavailable, the clause is marked 'not checked', not 'compliant'. Every external API has timeouts, retries and a circuit breaker. My colleague will show how we built this with agents."

## Speaker 3 — AI & Agents

**Slide 5 · AI-native process (40 s).** "Development runs as a pipeline. Specs: PRD, architecture, the API contract and eight ADRs; AGENTS.md holds the rules for the agent. Skills: 19 external ones pinned by SHA, 16 applied to real tasks, plus three of our own. The orchestrator takes a task from the validator to TDD in a separate git worktree, with a budget: 4 iterations, 400 thousand tokens, 3 dollars. QA: dev and QA take turns, plus red-team and every CI check. Every change is an issue, then a PR and green CI; pushing to main is blocked. For example, the differential-review skill found a billing bug, and we fixed it through a failing test. We have 247, 112 and 33 automated tests."

**Slide 6 · A task from the phone (35 s).** "You can send a task from your phone to a Telegram bot. The first run exposed a storage bug, which we fixed through a failing test. Then the validator worked as intended: it rejected one task under a PRD rule and another as internal tooling outside the product, all before any dev tokens were spent. It accepted the third task and created issue 475 itself. Over to the live demo."

## Speaker 2 — One-feature demo

**Slide 7 · Contract review, live (≈ 60 s).** Open zannote.kz → "Contracts" → the prepared "Employment contract No. 5". "I will show one feature: contract review. Here is the risk overview: findings, critical clauses, a map by section. Clause 2.1 sets a six-day week from 9 a.m. to 7 p.m. I click it, and Article 68 of the Labour Code opens on the right with the quote highlighted. I accept the fix, and the decision is saved. Export gives the corrected contract." *If the network fails, show the screenshot on the slide.*

**Slide 8 · You can verify it (20 s).** "You can verify every finding yourself. The hours are computed by code: 9.5 hours over 6 days is 57 hours against a 40-hour limit. The article opens alongside, and the quote is found in the stored text of the law. The result is a corrected contract and a report in DOCX and PDF. Over to infrastructure."

## Speaker 4 — Platform & SRE

**Slide 9 · Infrastructure (35 s).** "Everything runs in Yandex Cloud, region kz1, because a .kz domain must point to Kazakhstan IPs. Kubernetes, Postgres with pgvector and Odyssey, Valkey, secrets in Lockbox: all described in Terraform. Security: SSL Labs A+, HSTS, CSP, ModSecurity, Trivy, keyless OIDC. Releases go through Argo CD as a canary with auto-rollback, and DEV and prod are separated. Observability: traces, metrics and logs share one trace_id, and API p95 on prod is 22 ms. The AI on-call is read-only; in a drill the pod recovered in 11.6 seconds; a real incident has a postmortem."

**Slide 10 · Load (50 s).** "We generated load with k6 and real Chromium. We assume 10 percent of users are active at once. At one thousand users: 16 requests per second, read p95 316 ms, zero errors. At five thousand we found the breaking point. It is not the database: 90 connections, and the pooler copes. It is the CPU of a 2 vCPU node, and new pods hit the cloud quota. What we did: keep-alive removed dropped connections, and we trimmed DEV to make room for prod. Scenarios for 10 thousand and up to 100 thousand are ready in code; the next step is a dedicated node and k6-operator in the cluster. Back to the summary."

## Speaker 1 — Summary

**Slide 11 · Summary (10 s).** "ZanNote reviews a contract in minutes, and every finding is backed by an article of the law. Thank you! We are happy to take questions, each on our own part."

---

## Who answers which questions
| Question topic | Answers |
|---|---|
| Customers, interviews, users, pricing, unit economics | 1 |
| How the review works, citations, API, frontend, payments | 2 |
| Benchmark, orchestrator, skills, Telegram bot, budgets | 3 |
| Cloud, Kubernetes, Terraform, monitoring, load, billing | 4 |

## Cheat sheet: if asked directly, answer honestly
The jury sees the repository and asks each of us separately. So we do not volunteer these numbers, but we answer a direct question exactly as written here.

| Question | Honest answer | Where in the repo |
|---|---|---|
| How many interviews? | Eight conversations. Detailed notes and quotes for two (accountant, commercial director); the others declined recording, so they are not in our conclusions. The target was 15 | `docs/product/cusdev-log.md` |
| When did the gstack reviews run? | On 13.12, after the first version; we narrowed the product based on them | `docs/product/*-review.md` |
| How many users, and paying ones? | 6 external, 4 got a result, 2 reviewed a contract. No paying users: Polar is in test mode. 14 more are needed for the course target of 20. D7 cannot be measured yet: the first sign-up was on 15.12 | `docs/product/user-metrics-2026-12-17.md` |
| Did a lawyer check the benchmark? | No. The reference labelling is automated, and no lawyer has checked it. It is a technical score, not a legal one | `docs/qa/legal-bench/LEGAL_BENCHMARK.md` |
| Whose feedback drove the three cycles? | The product owner's, so internal, not from customers | `docs/product/feedback-to-ship.md` |
| Did the phone task reach a PR and DEV? | No, so far it reached issue #475; the next step is a PR and DEV | `presentation/dev-info.md` |
| Did you run 10K–100K? | No. The scenarios are ready, but they need a dedicated node and quota, which cost money | `docs/load-testing/REPORT.md` |
| Do alerts reach Telegram? | Alerts go to the AI on-call; sending to Telegram turns on once the bot token is added | `agents/oncall` |
| Did you restore the database from a backup? | No, that is a paid operation. The drill restarted a pod on DEV | `docs/infra/evidence/` |
| What does the cloud cost? | 27,272 ₸ for 13–17.12, all covered by the grant, 0 to pay. Forecast: about 200,000 ₸ a month | `docs/infra/finops/billing-2026-12-13_17.md` |
| Break-even? | It is a model built on assumptions: about 1,370 users at 3 % conversion. No revenue yet | `docs/product/financial-model.md` |
