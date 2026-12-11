# Product — ZanNote (max 3 pages)

**Problem.** People who work with Kazakhstan law (SME accountants, HR, in-house lawyers) lose
hours finding and verifying the right article, and generic chatbots cite articles that don't
exist. **Wedge:** your contracts + the exact laws they depend on, answered with clickable
proof, shared with your team, hosted in Kazakhstan.

Architecture overview: ![app](diagrams/1-application.png)

## Validation trail
| Step | Evidence | Result |
|---|---|---|
| gstack office-hours / CEO / design / eng reviews | `docs/product/*-review.md` | what we cut: … |
| Mom Test interviews | `docs/product/cusdev-log.md` | __ / 15 (commitments: __) |
| Kill criteria (set before interviews) | `competitive-teardown.md` | H1 __ · H2 __ · H3 __ |
| Anti-wrapper side-by-side (10 questions) | `anti-wrapper.md` | ChatGPT correct articles __/10, invented __; ZanNote __/10, 0 invented |
| Fake door / checkout intent | landing UTM funnel | __ visits → __ signups → __ checkout clicks |
| Cold outreach (100) | `outreach.md` | reply __ %, calls __, signups __ |
| Concierge pilot (5) | `concierge-pilot.md` | |

## Traction (funnel: UTM → landing → signup → first cited answer → D7)
| Stage | Users |
|---|---|
| Visits | |
| Signups | |
| First cited answer (Aha) | |
| Day-7 return | |

## Unit economics (`docs/product/unit-economics.md`)
LLM ≈ $0.002 per question (Gemini 2.5 Flash, thinking off). Gross margin at 1K / 10K / 100K: __ / __ / __.

## Iteration cycles < 24 h (`CHANGELOG.md`)
| # | Feedback (time) | Shipped (time) | Δ |
|---|---|---|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |
