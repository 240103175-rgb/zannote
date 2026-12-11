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
