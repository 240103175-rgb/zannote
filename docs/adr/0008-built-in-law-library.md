# ADR-0008: Built-in law library — users bring only their own documents
Status: accepted · 2026-12-13

**Context.** Until now a user had to find a code on the official legal portal, paste its link
into the notebook and wait for ingestion before ZanNote could check a contract. User feedback:
the product should not send people to another site or depend on them finding documents — "be the
place everyone comes to". The law texts themselves must still be the official ones; we cannot
"invent" a code, and an outdated edition is a correctness bug.

**Decision.**
1. A system-owned **library notebook** (`notebook.is_library`, migration `9d2f61c0a7e3`) holds the
   main codes (catalog in `services/library.py`: Labour Code, Civil Code general and special
   parts, Entrepreneurial Code). It is not visible as anyone's notebook.
2. **Every** retrieval (answers and contract reviews) searches the notebook's own sources **plus**
   the library (`hybrid_search(..., include_library=True)`). A review needs only the contract.
3. Citations into the library open through the user's own notebook (`GET …/chunks/{id}` allows a
   library chunk); private chunks of other notebooks stay 404 (tested).
4. A daily arq cron (02:00 Almaty, and at worker start) downloads the official consolidated text
   of each code from the Ministry of Justice's legal information system and re-ingests a code
   **only when its text hash changed** (no daily re-embedding). One failed download does not
   stop the others. Official texts of laws are not objects of copyright in Kazakhstan.
5. Offline (`ZN_LLM_MODE=fake`: CI, E2E, demos without network) the library is seeded from
   verified excerpts (`app/library/labour_code_offline.txt`, ст. 36, 56, 68, 88 ТК РК) and the UI
   labels them «демо-фрагменты»; codes without an excerpt are skipped, not invented.
6. `GET /v1/library` lists the codes for the UI («Законы РК уже внутри»). Users can still add
   their own sources (internal policies, other laws) by file, text or link.

**Consequences.** One copy of each code serves all users (storage and embedding cost no longer
grow with the number of notebooks). Retrieval candidates come from a larger pool; the existing
RRF + similarity threshold keeps the refusal behaviour. The product UI no longer names any
third-party site; provenance stays documented here and in the footer («по официальной
публикации»). Next: add the 2026 Tax Code once its document id is verified; Kazakh-language
editions for bilingual retrieval.
