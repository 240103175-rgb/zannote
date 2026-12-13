# gstack `/plan-ceo-review` — ZanNote PRD v0.4

| | |
|---|---|
| Skill | `garrytan/gstack` `plan-ceo-review` @ `87de8cc`: Step 0 (premise, existing-code leverage, dream state, alternatives, mode selection) + review sections |
| Run | 13.12.2026, Claude Code (agent session), after `/office-hours` |
| Plan under review | `docs/specs/PRD.md` v0.4 §3–§4 and the shipped V1 (`CHANGELOG.md`) |
| Timing note | Run after V1 was built, see `office-hours.md`. |

## 0A. Premise challenge
**Real problem:** an employment/lease/supply contract silently contains clauses that break the law,
and the person who issues it finds out from an inspector or a court. **Target outcome:** before
signing, they see which clauses break which article. **Do-nothing cost:** a fine or an invalid
clause, plus 1–2 h of a lawyer per contract. The plan addresses the pain directly (clause →
verdict → article), not a proxy — *if* premise 1 of `office-hours.md` holds.

## 0B. Existing code leverage
The whole 10-star workflow already exists: `services/clauses.py` (clause splitter),
`services/review.py` (per-clause retrieval + judge behind the citation gate), `ReviewPanel`
(verdicts, underlined words, PDF report). Nothing new needs building to run the validation
assignment.

## 0C. Dream state (12 months)
A company's HR uploads every new contract template; ZanNote re-checks all of them when the
Labour Code changes and tells them which clauses just became illegal. (Not V1 — recorded as the
retention hook in `competitive-teardown.md`.)

## 0E. Mode selection
Shipped V1 touches far more than 15 files and validation is at 0/15 → gstack rule:
**SCOPE REDUCTION.** *Because:* the product already contains the core workflow; every
additional feature now delays the evidence that decides whether the workflow is wanted, which
HOLD SCOPE would not stop.

## Scope decisions
| Item | Decision | Reason |
|---|---|---|
| Contract review (F11) + citation viewer (F7) | **Keep — the demo** | The only job the free state bot cannot do |
| Q&A over the notebook (F6) | Keep, secondary | Same notebook, no extra cost |
| Sharing with roles (F2), public answers (F10) | Keep | F10 is the growth loop the brief requires |
| Billing (F8) | Keep in test mode | Needed for the checkout-intent proof (fake door) |
| Telegram bot for users (F9) | **Freeze** | No interview has shown "I live in Telegram" yet (P4 has no evidence) |
| Full adilet mirror | **Cut** (confirmed) | Ingest on demand; not built |
| Contract drafting / generation | **Cut** (confirmed) | Liability, out of wedge; not built |
| Multi-LLM model picker | **Cut** (confirmed) | No user value; not built |
| Native mobile app | **Cut** (confirmed) | Responsive web; the mobile citation bug is fixed instead (see `design-review.md` D1) |
| Seasonal decorations, theme options | **Freeze, no more work** | Shipped already; zero validation value — a signal that feature work outran evidence |
| Any new feature | **Freeze until 5 interviews are logged** | Office-hours assignment |

## Review sections (findings)
| # | Section | Finding | Action |
|---|---|---|---|
| C1 | Error & rescue map | A failed review (LLM outage) still consumed one of 3 free reviews | Fixed — see `eng-review.md` E1 |
| C2 | Data flow edge cases | A review whose worker dies stays "running" forever | Fixed — `eng-review.md` E2 |
| C3 | Design & UX | Core "tap citation" moment invisible on phones | Fixed — `design-review.md` D1 |
| C4 | Long-term trajectory | North-star "contracts reviewed per week" is not yet instrumented as a funnel step with real users | Team: funnel screenshot after first external users |
| C5 | Security | IDOR, SSRF, prompt injection already probed by `zannote-redteam` | No change |

## What we cut or changed
- PRD §4 "Proposed cuts" are now **confirmed cuts** (none of them exist in code), and Telegram-for-users is frozen — `PRD.md` v0.5.
- Feature freeze recorded in `PRD.md` §4 and `docs/DEFENSE_CHECKLIST.ru.md`; the remaining days go to interviews, real users and the live load test.
- C1–C3 shipped as fixes with failing-first tests (branches `fix/review-refund-and-stale`, `fix/mobile-citation-viewer`).
