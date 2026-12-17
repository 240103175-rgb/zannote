# User acquisition metrics from prod (17.12.2026, 17:42 UTC)

**Source.** Workflow `user-metrics`, run [50116953726](https://github.com/240103175-rgb/zannote/actions/runs/50116953726) (#464).
- The script `scripts/ci/metrics/user_metrics.py` runs inside the prod api pod in one `READ ONLY` transaction.
- It prints aggregate counts only, never an email, name or id.
- No account was created and no data was changed.

## Accounts
| Class | Count | Rule |
|---|---|---|
| All accounts ever created | **55** | `app_user`, without the library's system user |
| Deleted | 44 | Throwaway accounts that CI smoke runs create and then delete |
| Active accounts | **11** | |
| — team | 2 | `ZN_ADMINS` |
| — test / automated | 1 | `@zannote.kz`, `smoke-`/`e2e`/`test` local parts, CI display names |
| — university / course domain | 2 | `.edu.kz`, `sdu` and similar: course participants, excluded |
| — duplicates | 0 | Same normalized email or the same browser as an earlier account |
| — **external candidates** | **6** | Everything else |

**Caveat.** The 6 external candidates all use public mail providers (gmail and the like).
- The script cannot tell whether one of them is a team member's personal account or a classmate's.
- **Before this number goes to the university, the owner must confirm each of the 6 in the admin panel.** Any team or course account found is passed to the workflow's `exclude_ids` input and the run is repeated.

## Funnel of the 6 external candidates
| Step | Users | Rate |
|---|---|---|
| Signed up (15.12–17.12) | 6 | — |
| Asked a question | 4 | 67 % |
| Got a cited answer | 3 | 50 % |
| Started a contract review | 2 | 33 % |
| **Finished the first contract review** | **2** | 33 % |
| **Activated** (a cited answer or a finished review) | **4** | **67 % signup → activation** |
| No activity | 2 | 33 % |
| Day-7 retention | — | **Not measurable yet**: the oldest signup is from 15.12, so none is 7 days old |

## Sources and UTM
- Signups by first touch: `direct` 4 and `untracked` 2. Untracked means the browser sent no visit id: storage was blocked, or the account predates the funnel. Activated users: direct 2, untracked 2.
- Visits recorded: 30, all `direct`. **No UTM-tagged campaign has produced a visit yet.**

## Plans and payments
- All 11 active accounts are on **Free**.
- Paid subscriptions: **0**. Payments by external candidates: **0**.
- Polar runs in **sandbox**, so even a paid plan would be a test payment, not revenue.

## Against the university requirement
The requirement is **≥ 20 real external users or ≥ 5 active B2B pilot teams**.
- Now: at most **6 external users**, pending the owner's check; **0 pilot teams**.
- **At least 14 more external users are needed**, or 5 pilot teams. If the owner's check removes any of the 6, the gap grows by the same number.

## Interviews
The owner states that 15 customer interviews were held. **No interview notes are in the repository yet:** `cusdev-log.md` is still empty. They will be recorded, anonymized, only from the owner's actual notes. Until then the audit counts them as **not evidenced**.
