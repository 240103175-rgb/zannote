# PRD — ZanNote v1

Status: **Draft v0.5** — 13.12.2026: scope frozen and ICP sharpened after the gstack reviews
(`docs/product/office-hours.md`, `ceo-review.md`). v0.4 (12.12): repositioned around contract review (see §0). Update after
CusDev synthesis (`docs/product/cusdev-synthesis.md`).
Track: **B #20 — Perplexity / NotebookLM (source-grounded AI research)**, localized for Kazakhstan.

## 0. Positioning change (v0.4)
A free official AI chat bot («Цифровой помощник») on adilet.zan.kz already answers general legal
questions with links to norms (see `docs/product/competitive-teardown.md`). A Q&A-only ZanNote
would compete with a free state service. v0.4 makes **contract review** the core workflow: the
user's own document is checked clause by clause against the laws in the notebook — something the
state bot cannot do (no document upload). Q&A remains, over the same notebook. New hypothesis
H4 below; the kill gate gains a matching row.

## 1. Problem
People who work with Kazakhstan legislation (in-house lawyers, accountants,
HR specialists, law students, small-business owners) need answers like
"what is the notice period for terminating an employment contract and which
article says so?". Today they:
- search adilet.zan.kz manually (slow, keyword-only, many redactions/versions),
- paste fragments into ChatGPT, which **invents article numbers** and does not know
  the current redaction,
- pay for Параграф / Онлайн.Зан / Юрист (expensive, desktop-era UX, no AI answers
  with verifiable citations).

Hypotheses to validate in CusDev (kill gate in §7):
- H1: target users spend ≥ 2 h/week finding and verifying legal norms.
- H2: they distrust generic chatbots *because* citations are wrong/unverifiable.
- H3: they would pay ≥ 3 000 ₸/month for verifiable answers over their own document set.
- H4: they regularly check contracts (employment, lease, supply) against the law themselves or
  pay a lawyer for it, and would use a clause-by-clause check with cited norms.

## 2. Target user (ICP)
Primary: **in-house accountants / HR / lawyers at SMEs in Almaty & Astana** (1–3
people per company handling compliance, no budget for a law firm).
Sharpest hypothesis to test first (v0.5, from `/office-hours` Q3): **the HR specialist of a 20–100
person ТОО who issues employment contracts from an old template** and is the one blamed when the
labour inspection fines the company (probation > 3 months, > 40 h week).
Secondary (acquisition channel): **law students** (exam prep on codes, course papers).

## 3. Core "10-star" workflow (the one thing we demo)
1. User creates a notebook "Договоры ТОО".
2. Adds sources: Трудовой кодекс РК (by adilet URL) and their employment contract (PDF/DOCX).
3. Clicks **«Проверить договор»** and picks the contract.
4. Within a minute sees «2 пункта противоречат закону»: each clause has a verdict
   (противоречит / соответствует / нормы в блокноте нет), the violating words are underlined,
   and a citation chip opens the exact article/paragraph highlighted in the source viewer.
5. Asks a follow-up question over the same notebook ("Можно ли уволить сотрудника на больничном?")
   and shares the notebook (read-only link) with the accountant.

## 4. Scope
### In V1 (walking skeleton, every item traced to a CusDev pain)
| ID | Feature | Pain ref |
|---|---|---|
| F1 | Google sign-in | onboarding friction |
| F2 | Notebooks CRUD + share link (viewer/editor roles) | P3 collaboration |
| F3 | Source ingestion: adilet.zan.kz URL, PDF, DOCX, plain text | P1 time-to-find |
| F4 | Structure-aware chunking (Статья / пункт / подпункт) | P2 wrong citations |
| F5 | Hybrid retrieval (pgvector + Postgres FTS, RRF fusion) | P1 |
| F6 | Grounded answer with inline citations, `insufficient_context` refusal | P2 trust |
| F7 | Citation viewer (open source at the cited span) | P2 |
| F8 | Billing: Free (3 notebooks, 50 q/mo) / Pro 3 990 ₸ / Team 14 990 ₸ via Polar | WTP proof |
| F9 | Telegram bot: ask a notebook from Telegram | P4 "I live in Telegram" |
| F10 | Public shared answer pages (growth loop + SEO) | growth |
| F11 | **Contract review**: split a contract into clauses, check each against the notebook's laws, verdict + quote + cited norm, live progress; Free 3 / Pro 50 / Team 300 reviews per month | H4, differentiation vs the free state bot |

### Cuts (confirmed by gstack `/plan-ceo-review`, `docs/product/ceo-review.md`)
- Full legal database mirror of all of adilet (we ingest on demand + top 15 codes).
- Contract drafting / generation (liability, out of wedge).
- Multi-LLM model picker.
- Native mobile app (responsive web; the mobile citation viewer was fixed instead).

### Feature freeze (v0.5)
No new features until 5 interviews are logged in `cusdev-log.md`; F9 (Telegram for users) is
frozen as-is. Remaining time goes to interviews, real users, the live load test and fixes.

## 5. Non-functional requirements
| NFR | Target |
|---|---|
| Answer latency | p95 ≤ 8 s end-to-end, first token ≤ 2 s |
| Read API latency | p95 ≤ 300 ms for notebook/source reads at 10K users |
| Availability | 99.5 % monthly for `api` |
| Grounding | ≥ 95 % of answer sentences have a valid citation on golden set |
| Citation accuracy | ≥ 90 % cited span actually supports the sentence (LLM-judge + human sample) |
| Hallucinated article numbers | 0 on golden set |
| Contract review | 0 false conflicts and 100 % recall of numeric-limit violations on the labelled set (CI, fake judge); full recall/precision reported with Gemini (`evals.review_run --live`); 60-clause contract reviewed in ≤ 60 s |
| Privacy | user documents never leave the cluster except to the LLM API; no doc text in logs |

## 6. Acceptance criteria
See `docs/specs/ACCEPTANCE.md` (Gherkin; each scenario maps to an E2E or integration test).

## 7. Kill / pivot criteria (decided up front)
- If < 8 of 15 interviews confirm H1 (≥ 2 h/week) → pivot ICP to law students only.
- If < 5 of 15 mention distrust of chatbot citations (H2) → pivot from "verifiable
  answers" to "document Q&A over own contracts".
- If 0 LOIs / deposits after 30 outreach contacts → re-price or pivot to B2B pilot.
- If < 6 of 15 check contracts against the law at least monthly (H4) → contract review becomes a
  secondary feature and Q&A over own documents leads again.

## 8. Metrics
North star: **contracts reviewed per week** (reviews where the user opened ≥ 1 cited norm).
Secondary: verified answers per week (answers where the user clicked ≥ 1 citation).
Funnel: UTM visit → signup → law + contract added → first review with a finding (Aha) → D7 return.
