# "Kill-the-prompt" test: why this is not a ChatGPT wrapper

**Claim to disprove:** "A user gets the same value by pasting the law and the question into
ChatGPT/Claude in 30 seconds."

## Where the 30-second prompt breaks
| Job | ChatGPT in 30 s | ZanNote | Where it lives in the code |
|---|---|---|---|
| Use the *current* redaction of 3–4 codes (hundreds of pages each) | A code doesn't fit in a paste; users paste a fragment and lose the context that matters | Whole codes are ingested from adilet once, chunked by Статья/пункт, and kept in the notebook | `services/chunker.py`, `services/ingestion.py` |
| Answer only from what's in front of it | Falls back on training data, mixes in Russian Federation norms, invents article numbers | Retrieval-gated: without a relevant source → `insufficient_context`; sentences citing article numbers absent from the cited chunk are removed | `services/retrieval.py: is_sufficient`, `services/answering.py: validate_citations` |
| Prove each sentence | A paragraph with no links, or links that don't match | Every sentence has a citation chip that opens the exact paragraph highlighted | `qa.render_answer`, `SourceViewer` |
| Persistent working set | Chats are disposable; re-paste every time | The notebook persists (laws + the company's contracts) and is shared with roles | `notebook`, `notebook_member`, `share_link` |
| Team collaboration | Personal chat history | Viewer/editor roles, share links, public answer pages for clients | `routes/notebooks.py`, `/a/[slug]` |
| Confidential contracts | Data leaves Kazakhstan; a professional-liability concern | Hosted in Yandex Cloud kz1; no training on customer data; documents never logged | ADR-0003, `core/telemetry.py` redaction |
| Measurable quality | No regression suite | Golden-set evals in CI (grounding, citation accuracy, refusals, 0 hallucinated articles) | `apps/api/evals/` |
| Where they already are | Separate app | Telegram bot over the same notebook | `routes/telegram.py` |

## Side-by-side protocol (run it, record it, attach the results)
1. Take 10 real questions from CusDev interviews (e.g. "можно ли уволить на больничном",
   "срок выплаты зарплаты", "сверхурочные на вредных работах").
2. ChatGPT (free) and Claude: paste the question with no context, then the question plus the most
   relevant article you can find in 30 seconds.
3. ZanNote: the same questions in a notebook with Трудовой кодекс РК from adilet.
4. For each answer, a teammate who did not write it scores: correct article? correct
   redaction? verifiable in < 30 s? invented numbers?
5. Put the table and screen recordings here.

| # | Question | ChatGPT correct article | Invented numbers | ZanNote correct article | Time to verify (ChatGPT / ZanNote) |
|---|---|---|---|---|---|
| 1 | | | | | |

---

## Kill-the-prompt, part 2: the contract review workflow (17.12.2026, issue #437)

The chatbot comparison above needs a reply from a chatbot. **The side-by-side protocol has not been
run yet:**
- the 10 questions should come from CusDev interviews, and none have been recorded;
- the team has no approved LLM budget left for the ZanNote side.

The table stays empty until a person runs it. Nothing below was produced by a chatbot.

What *can* be shown without a chatbot run is the job a single prompt structurally cannot do.
Each row is a step of the real workflow, with the code that does it, a test that proves it, and a
screenshot from the 17.12 QA pass.

**The job:** an HR manager checks a 6-page employment contract against the Labour Code. They
decide on each finding, keep notes, fix the contract, compare the new version with the old one,
and hand a report to their director. Next week they come back and continue.

| # | Step of the job | What one prompt in a chatbot does | What ZanNote does (implemented) | Proof |
|---|---|---|---|---|
| 1 | Have the law at hand | The user must find and paste the right articles; the model fills gaps from memory, including other countries' law | Built-in library of RK codes, chunked by article and paragraph, with legal status and dates; no adilet call at request time | `services/library.py`, `services/law_meta.py`; `tests/integration/test_library.py`; screenshot `docs/qa/prod-2026-12-17/law-status.png` |
| 2 | Upload the contract (PDF/DOCX) | Paste limits; the layout and clause numbers are lost | Ingestion keeps the clause numbering; DOCX preview; the original file is kept privately | `services/ingestion.py`, `services/clauses.py`, `docx_preview.py`; `test_studio2.py::test_original_file_is_kept_and_private`; `docx-preview.png` |
| 3 | Clause-by-clause check with the article quoted | One paragraph of prose; article numbers can be invented | Per-clause retrieval and judgement behind the citation gate. A finding without a retrieved norm is not shown; an article number missing from the cited chunk is removed | `services/review.py`, `services/answering.py` (`validate_citations`); `test_reviews.py`; `364-finding-detail.png`, `364-law-panel.png` |
| 4 | Numbers checked by arithmetic, not by the model | The model "estimates" hours and dates | Deterministic math on working hours, breaks, days per week and terms. The limit is taken only from a retrieved norm, and its chunk id is kept | `services/contract_math.py`, `contract_dates.py`; `test_studio.py::test_schedule_conflict_is_proved_by_arithmetic`; `398-contract-dates-local.png` (local build) |
| 5 | Missing clauses | Not asked, not checked | A pass for mandatory provisions, each backed by a norm | `services/contract_intel.py`; `test_studio.py::test_missing_provisions_are_backed_by_a_norm` |
| 6 | Decide on every finding, undo, come back tomorrow | Chat history; nothing is a decision | Accept or reject each finding, with undo stored on the server; the decisions, a draft and a completion summary persist | `decideFinding`, `decideFindings`, `undoFindingDecision`, `getReviewStats`; `test_review_undo.py`, `test_studio.py::test_decisions_draft_versions_restore`; `404-review-bar.png`, `404-review-complete.png` |
| 7 | Comments and saved articles | — | Review comments (only the author can edit them); saved law articles with notes | `addReviewComment`, `saveArticle`; `test_studio.py::test_comments_are_editable_by_their_author_only`, `test_saved.py` |
| 8 | New contract version, compare with the old one | The user pastes both and reads the model's summary | Versions of a review, plus a clause-aligned, deterministic comparison of amounts, dates, durations and penalty/termination language | `createReviewVersion`, `restoreReviewVersion`, `compareContracts`, `services/compare.py`; `test_studio.py::test_decisions_draft_versions_restore` |
| 9 | Report for the director | Copy and paste | Server-side PDF, DOCX and XLSX export of the review | `exportReview`, `services/review_export.py`, `pdf_export.py`; `test_studio.py::test_exports`, `test_studio2.py::test_xlsx_and_report_options`; `export-menu.png` |
| 10 | Keep it in a team workspace, private to the team | Personal chat | Notebooks with members and roles, share links, trash and restore. Another user's review returns 404 | `routes/notebooks.py`; `test_studio.py::test_studio_routes_hide_foreign_reviews`, `test_api_flow.py` |
| 11 | Plan limits and paid features | — | Quotas per plan, enforced on the server; Polar subscriptions with signed, idempotent webhooks (tested in sandbox only) | `services/quota.py`, `routes/billing.py`; `test_billing_lifecycle.py`, `test_embed_quota.py` |
| 12 | Honest limits | Confident tone | Says when the text is only the current version (`current_text_only`). The completion screen does not call the contract "safe" | `listLawVersions`; `test_law_meta_versions.py`; `404-review-complete.png` |

**Why 30 seconds is not enough:** steps 1–5 could be imitated by a long prompt, without
guarantees. Steps 6–12 are state, arithmetic, files and permissions, and a chat window does not
keep them. The product's value is the review as a persistent, checkable object, not one answer.

**What this does not prove:**
- that the findings are legally complete or correct. That needs the expert review in
  `docs/qa/legal-bench/EXPERT_REVIEW.csv`, which has not been filled yet;
- that users want this, which needs the interviews in `cusdev-log.md`.
