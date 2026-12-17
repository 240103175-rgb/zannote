# Feedback → ship cycles (verified from the GitHub API, 17.12.2026)

**Source of all three cycles: the product owner testing the live site.** It is **not** external customer feedback and not analytics: no external user has filed an issue yet (`docs/product/user-metrics-2026-12-17.md`). All times are UTC (Almaty = UTC+5).

| # | Feedback (issue opened) | Implementation PR (merged) | Tests in the PR | In production (deploy-prod run) | Feedback → prod |
|---|---|---|---|---|---|
| 1 | #405 phone header controls, hero wording — 12:39:21 | #408 — 12:58:43 | `e2e/header-phone.spec.ts`, `e2e/landing.spec.ts` | 13:41:04 (run 50064091541)¹ | **1 h 02 min** |
| 2 | #404 review undo persisted, comment events, unverified counter — 11:52:10 | #406 — 12:52:01 | `tests/integration/test_review_undo.py`, `e2e/review-flow.spec.ts`, `e2e/review.spec.ts`, `src/lib/studio.test.ts` | 13:41:04 (run 50064091541)¹ | **1 h 49 min** |
| 3 | #414 positioning wording, kk/en hero — 13:55:56 | #418 — 14:21:53 | `e2e/landing.spec.ts`, `src/lib/siteContent.test.ts` | 14:33:34 (run 50074597224) | **38 min** |

¹ Cycles 1 and 2 first triggered deploy runs that did not ship:
- #406's run 50057171528 failed on an all-digit image tag;
- #408's run 50058375840 was cancelled behind it.

Both changes reached production with the fix #412 (`docs/infra/postmortem-01.md`). All three cycles are well within 24 hours. CI was green on every PR before merge.

**Not yet done:** a cycle that starts from **external** customer feedback or from analytics.
