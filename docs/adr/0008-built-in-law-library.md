# ADR-0008: Built-in law library — the core codes live inside ZanNote
Status: accepted · 2026-12-15 (written down 2026-12-17, issue #72)

**Context.** Users came to check their own contract or ask a question, and the first step was
"go to adilet.zan.kz, find the code, paste the link". That step lost people and, at request time,
depended on adilet (slow, incomplete TLS chain #81, JS-only pages #230) and on the Gemini embedding
quota (a full code is thousands of chunks). Product decision: a user should not leave ZanNote to
get the law; they add only their own documents.

**Decision.**
1. **One system-owned library notebook** (`LIBRARY_NOTEBOOK_ID`, owner `LIBRARY_USER_ID`) holds
   the official texts. Catalog in `apps/api/app/services/library.py` (`CATALOG`): Labour Code,
   Civil Code (general and special parts), Code on Administrative Offences, Consumer Protection
   Law, Marriage and Family Code — each with its adilet URL.
2. **Fetch and embed once, in the worker, not per request** (#223). `seed_library` is idempotent:
   it creates missing library sources and ingests only those not `ready`. It runs on every worker
   start (a run with everything ready is a few SELECTs; stale arq keys of a killed seed are cleared
   first, #236). The source key is `sha256(url)`, the same as a pasted link, so the library and a
   user's own link dedupe in a notebook.
3. **Protect the shared embedding quota** (#233, #246): `ZN_LIBRARY_SEED` limits which laws are seeded
   (default `labor-code,consumer-protection`), `ZN_LIBRARY_PACE_S` paces batches, and the backfill
   cron sends one 100-text batch every 10 minutes, so user questions keep their quota.
4. **Adding a law to a notebook is a copy, not a fetch** (#223): `POST /v1/notebooks/{id}/sources/library` copies the
   stored chunks and vectors into the user's notebook in one SQL statement. No adilet call and no
   Gemini call at request time; citations point into the user's own notebook, so another user's
   private chunks are never reachable (tested in `tests/integration/test_library.py`).
5. **Public reading without adilet** (#271): `/library` and `/library/[slug]` read the stored text
   (`GET /v1/library`, `/v1/library/{slug}/text`, `/v1/library/search`: full text, rate-limited,
   no Gemini). Admins edit metadata and keep versions (`/v1/admin/library/*`, #266, #409).
6. **The official text is not changed.** UI strings are localised (kk/en names, #384); the law text
   stays the official Russian redaction, marked `lang="ru"`, with a link to the official Kazakh text.

**Consequences.**
- Adding a law is instant and works when adilet or Gemini is down; answers stay grounded in a
  stored, hashed text (ADR-0005 citation gate unchanged).
- A redaction change on adilet reaches users only when the library is re-seeded: freshness is a
  worker job, not a page load. There is no daily scheduled re-fetch today; re-seeding happens on
  worker start and through the admin editor. A scheduled re-fetch with a SHA-256 comparison is the
  next step and is not claimed as done.
- Only the seeded subset is ready on a small embedding quota; the rest of the catalog fills in as
  quota allows.
- Storage grows with the number of notebooks that copy a code (chunks and vectors per notebook).
  This was chosen over cross-notebook retrieval to keep authorization simple: a notebook only ever
  searches its own chunks.

**Differs from the first plan in #72.** The plan searched "the notebook's own sources plus the
library" at query time. The build copies a law into the notebook instead (point 4), so retrieval
(`services/retrieval.py`) never crosses notebooks. The Entrepreneurial Code from the first plan is
not in the catalog; the Code on Administrative Offences, consumer and family laws are.
