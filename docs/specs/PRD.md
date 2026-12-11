# PRD — ZanNote v1

Status: **Draft v0.3** (update after CusDev synthesis — see `docs/product/cusdev-synthesis.md`)
Track: **B #20 — Perplexity / NotebookLM (source-grounded AI research)**, localized for Kazakhstan.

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

## 2. Target user (ICP)
Primary: **in-house accountants / HR / lawyers at SMEs in Almaty & Astana** (1–3
people per company handling compliance, no budget for a law firm).
Secondary (acquisition channel): **law students** (exam prep on codes, course papers).

## 3. Core "10-star" workflow (the one thing we demo)
1. User creates a notebook "Трудовые споры".
2. Adds sources: Трудовой кодекс РК (by adilet URL), their own employment contract PDF.
3. Asks in Russian or Kazakh: "Можно ли уволить сотрудника на больничном?"
4. Gets an answer in ≤ 8 s where **every sentence has a citation chip** →
   click opens the exact article/paragraph highlighted in the source viewer.
5. Shares the notebook (read-only link) with a colleague.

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

### Proposed cuts (confirm/adjust after gstack `/plan-ceo-review`, record in `docs/product/ceo-review.md`)
- Full legal database mirror of all of adilet (we ingest on demand + top 15 codes).
- Contract drafting / generation (liability, out of wedge).
- Multi-LLM model picker.
- Mobile app (Telegram bot covers mobile).

## 5. Non-functional requirements
| NFR | Target |
|---|---|
| Answer latency | p95 ≤ 8 s end-to-end, first token ≤ 2 s |
| Read API latency | p95 ≤ 300 ms for notebook/source reads at 10K users |
| Availability | 99.5 % monthly for `api` |
| Grounding | ≥ 95 % of answer sentences have a valid citation on golden set |
| Citation accuracy | ≥ 90 % cited span actually supports the sentence (LLM-judge + human sample) |
| Hallucinated article numbers | 0 on golden set |
| Privacy | user documents never leave the cluster except to the LLM API; no doc text in logs |

## 6. Acceptance criteria
See `docs/specs/ACCEPTANCE.md` (Gherkin; each scenario maps to an E2E or integration test).

## 7. Kill / pivot criteria (decided up front)
- If < 8 of 15 interviews confirm H1 (≥ 2 h/week) → pivot ICP to law students only.
- If < 5 of 15 mention distrust of chatbot citations (H2) → pivot from "verifiable
  answers" to "document Q&A over own contracts".
- If 0 LOIs / deposits after 30 outreach contacts → re-price or pivot to B2B pilot.

## 8. Metrics
North star: **verified answers per week** (answers where user clicked ≥ 1 citation).
Funnel: UTM visit → signup → first source added → first cited answer (Aha) → D7 return.
