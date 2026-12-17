# Differential security review: PR #393 (Polar subscription lifecycle)

Skill: `differential-review` (trailofbits/skills @ c8b8821), run 17.12.2026 for issue #431.
Commit reviewed: `5fcfaab` — `fix(billing): full Polar subscription lifecycle tests; ignore out-of-order events (#393)`.

## Phase 0 — triage

| File | Change | Risk |
|---|---|---|
| `apps/api/app/api/routes/billing.py` | upsert guard on `polar_modified_at`, `_parse_time` | **HIGH**: value transfer (plan = what the user paid for), external input (webhook) |
| `apps/api/app/models.py` | new nullable column `polar_modified_at` | MEDIUM: state |
| `alembic/.../b2d4f6a8c0e1_subscription_modified_at.py` | add column, nullable | LOW: expand-only, forward-compatible |
| `tests/integration/test_billing_lifecycle.py` | 175 lines of lifecycle tests | LOW |

Codebase size: MEDIUM (~70 API modules). Strategy: FOCUSED on the HIGH file.

## Phase 1 — code analysis

The change adds a `WHERE` to `ON CONFLICT DO UPDATE` so a stored row is overwritten only when:
`stored IS NULL OR excluded IS NULL OR stored <= excluded`.

No code was removed. Signature checks (`sign_standard_webhook`, replay window, idempotency row by
`webhook-id`) are unchanged and stay in front of this code.

## Phase 2 — test coverage

The new tests cover the out-of-order case only with events that **carry** `modified_at`: the test
helper always fills it with `now()`. No test sends `modified_at: null`.

## Phase 3 — blast radius

`apply_subscription_event` is called only from the Polar webhook route. Its result, `Subscription.plan`,
is read by every quota check (`/v1/billing/usage`, answers, reviews, uploads), so a wrong row changes
what a user can use everywhere.

## Phase 5 — adversarial

**Finding F1 — MEDIUM (fixed in #430, issue #429).**
In Polar's API a subscription's `modified_at` is `string | null`. It is null on an object that was
never modified, which is the usual case for `subscription.created`. The second branch of the guard
(`excluded IS NULL`) lets any such event win over a newer stored row.

Scenario (no attacker needed, Polar retries on its own):
1. `subscription.created` (status active, `modified_at: null`), delivery times out on our side.
2. User's card fails, `subscription.revoked` arrives and is applied (plan → free).
3. Polar retries step 1 with a new delivery. The `excluded IS NULL` branch is true, the row is
   overwritten, and the user is on Pro without paying.

An outside attacker cannot forge the event (Standard Webhooks HMAC). So exploitability needs Polar's
own retry, and the impact is a lost subscription fee, not data access.

Fix: take `modified_at`, or `created_at` when it is null, as the version. Regression test
`test_a_late_created_event_without_modified_at_does_not_revive_a_revoked_plan` failed on main
(`pro`), passes with the fix (`free`). See PR #430.

**Checked, not a finding:**
- `_parse_time` returns `None` on garbage → the event wins. That is only reachable with a signed
  event, so it is Polar's data, not an attacker's.
- Equal timestamps (`<=`) apply the later delivery: harmless, the content is the same version.
- `datetime.fromisoformat` accepts Polar's `Z` suffix on Python 3.12.

## Coverage and confidence

- Reviewed: the HIGH file line by line, its only caller, the tests, Polar's published schema for the field.
- Not reviewed: Polar's real sandbox delivery (no Polar access from this session).
- Confidence in F1: high. The guard's code and the schema both show it, and a test reproduces it.
