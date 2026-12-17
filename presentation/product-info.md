# Product — ZanNote (max 3 pages)

**Problem.** People who work with Kazakhstan law (SME accountants, HR, in-house lawyers) lose
hours finding and verifying the right article, and generic chatbots cite articles that don't
exist. General questions are already answered for free by the state AI bot on adilet.zan.kz.
**Positioning:** an independent personal legal workspace (not affiliated with adilet.zan.kz; law texts come from the official source). **Wedge:** check *your* contract against the law clause by clause — each finding quotes the
clause and opens the exact article — shared with your team, hosted in Kazakhstan.

Architecture overview: ![app](diagrams/1-application.png)

## Validation trail (only what was actually done; empty means not done)
| Step | Evidence | Result |
|---|---|---|
| gstack office-hours / CEO / design / eng reviews | `docs/product/*-review.md` | Run 13.12, **after** V1 was built (stated in each file). CEO review → SCOPE REDUCTION to the contract-check workflow; design review → mobile citation fix; eng review → quota-refund and stale-review fixes, each with a failing-first test |
| LLM-graded legal benchmark | `docs/qa/legal-bench/` | Offline grading of 56 clauses; expert review sheet prepared (`EXPERT_REVIEW.csv`), **expert scores not yet filled** |
| Mom Test interviews | `docs/product/cusdev-log.md` | **0 / 15 recorded.** Not done yet |
| Kill criteria (set before interviews) | `cusdev-synthesis.md` | Thresholds set (e.g. 0 LOIs after 30 contacts → kill H3); no results yet |
| Anti-wrapper / kill-the-prompt | `anti-wrapper.md` | **Workflow comparison done** (17.12): 12 steps of the contract review job, each mapped to implemented code, a test and a screenshot. Steps 6–12 (decisions with undo, comments, versions, comparison, exports, team access, quotas) are state that a chat window does not keep. **The chatbot side-by-side is not run** (it needs interview questions and an LLM budget) |
| Benchmark vs the Әділет bot | `benchmark-vs-adilet.md` | Template only, not run |
| Fake door / checkout intent | Polar checkout | Owner tested the **sandbox** checkout by hand; no real visitors or payments |
| Cold outreach | `outreach.md` | Not sent yet |
| Concierge pilot | `concierge-pilot.md` | Not run |

## Traction
No users outside the team are recorded yet, so the funnel (visits → signups → first cited
answer → D7) has no numbers. The funnel events and UTM tags are in the product; the numbers will
come from the admin stats page once real users arrive.

## Unit economics (`docs/product/unit-economics.md`)
Computed from list prices: LLM ≈ **$0.00196 per question** (3 600 in + 350 out tokens, Gemini 2.5
Flash, thinking off); embedding ≈ $0.009 per 60K-token document; the free tier is capped at about
$0.12 per user per month. Plan mix, usage and FX are **assumptions** (labelled as such). Infra
cost from the billing console is not filled in yet, so gross margin and CAC payback are **not
computed**.

## Iteration cycles < 24 h (`CHANGELOG.md`)
The only feedback so far comes from the team owner testing the live site, not from external users:

| # | Feedback (issue opened, UTC) | Shipped (PR merged, UTC) | Δ |
|---|---|---|---|
| 1 | Phone header icons uneven, hero wording — #405, 17.12 12:39 | PR #408, 17.12 12:58 | 19 min |
| 2 | Review: undo after reload, unverified counter — #404, 17.12 11:52 | PR #406, 17.12 12:52 | 60 min |
| 3 | Positioning wording out of date — #414, 17.12 13:55 | PR #418, 17.12 14:21 | 26 min |
