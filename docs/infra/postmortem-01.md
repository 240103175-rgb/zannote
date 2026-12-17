# Postmortem 01 — Production deploy blocked by an all-digit image tag (blameless)

> **This is a real incident, not a drill.** It happened on the production deploy
> pipeline on 17 Dec 2026. Every timestamp below comes from the GitHub Actions run
> log and the GitHub issue and pull request API. No game-day drill has been run
> yet; drills will be logged separately in `GAME_DAY.md`.

| | |
|---|---|
| Date / duration | 17 Dec 2026, 17:52 → 18:41 Almaty (49 min from the bad merge to a successful deploy) |
| Severity | SEV-3: the release was blocked. There was no user-facing outage and no data was lost. |
| Detected by | The `deploy-prod` workflow failed at step "Point Argo CD at the new image" (18:17:14). Our Prometheus alerts did not fire, because the running version stayed healthy. |
| Responders | Repository owner, with an AI coding agent (Claude Code) writing the fix |

## Summary
PR #406 (Studio review bar) was merged to `main`. Its short commit SHA was `1388811`, which is all digits. The deploy workflow passed it to Argo CD as `--set image.tag=1388811`. Helm read the value as an `int64`, not a string. Then `trunc` in `templates/migrate-job.yaml` failed with "wrong type for value; expected string; got int64".

Argo CD could not render the chart, so the new version was never rolled out. Production kept serving the previous release (`1ff952b`), which was healthy. The fix (#412) makes the chart turn the tag into a string, and makes the workflows pass the tag with `forceString`. A CI render test with an all-digit tag now guards against it.

## Impact
- **Users:** none. The old version kept serving traffic. There were no 5xx and no downtime.
- **Delivery:** the Studio feature from #406 reached production about 49 minutes later than planned.
- **Error budget:** none consumed. This was a delivery-pipeline failure, not an availability one.

## Timeline (UTC+5, Almaty)
| Time | Event | Source |
|---|---|---|
| 17:52:01 | PR #406 merged to `main` (commit `1388811`) | PR API `merged_at` |
| 17:52:04 | `deploy-prod` run 50057171528 starts | Actions run |
| 17:55:27 | Step "Point Argo CD at the new image (GitOps sync + canary)" starts.  | Actions step log |
| 18:17:14 | That step fails after its wait timeout | Actions step log |
| 18:18:12 | Run 50057171528 ends: failure | Actions run |
| 18:20:48 | Issue #411 opened with the root cause | Issue API `created_at` |
| 18:21:17 | Fix PR #412 opened | PR API |
| 18:29:00 | PR #412 merged (commit `e6d1e48`) | PR API `merged_at` |
| 18:29:03 | `deploy-prod` run 50064091541 starts | Actions run |
| 18:41:04 | Run 50064091541 succeeds. Production on `e6d1e48` (it includes #406). | Actions run |

## Root cause
- **Type coercion.** Helm parses `--set` values as YAML scalars. A seven-character hex SHA with only digits (probability ≈ (10/16)^7 ≈ 3.7 % per commit) becomes a number.
- **The chart assumed a string.** `image.tag` was always treated as a string: `trunc 63` for the migrate Job name.
- **No test for this case.** The chart had never been rendered with a numeric tag in CI.

## Detection
- **What caught it:** the deploy workflow's own failure, not monitoring. This was the right signal: nothing user-facing was wrong.
- **Gap:** the failing step ran for about 22 minutes (17:55:27 → 18:17:14) before it failed, because it waits for the sync and canary to finish instead of checking for a render error first.

## Mitigation and recovery
- **Mitigation needed:** none. Argo CD refused the bad render, so the previous ReplicaSet and Rollout stayed in place. That is the GitOps guard working as intended.
- **Recovery:** a forward fix. Rollback was not needed because nothing had been rolled out.

## What went well
- Argo CD fails closed: an unrenderable chart never reaches the cluster.
- The root cause was in the error text, so the fix took about 8 minutes from issue to merge.

## What went wrong
- The workflow waited for a timeout instead of failing as soon as Argo CD reported `ComparisonError`.
- Our alert rules only watch the running service, so a blocked release does not page anyone.
- The AI on-call responder (`oncall-responder`) was later found in `InvalidImageName`. The evidence run on 17 Dec, 20:52 Almaty, showed it in this state for about 3 days. It could not have diagnosed an alert at the time. This is tracked separately.

## Lessons
- Treat every `--set` value that is an identifier as a string (`--set-string` / `forceString`).
- Render the chart in CI with hostile values (all-digit tag, long tag), not only with defaults.

## Preventive actions
| Action | Owner | Issue / PR | Status |
|---|---|---|---|
| Chart quotes `image.tag`; workflows pass it with `forceString` | Full-stack | #411 / #412 | Done |
| CI renders the chart with an all-digit tag | Full-stack | #412 | Done |
| Fail the deploy step fast when Argo CD reports `ComparisonError` instead of waiting for the timeout | Platform | to file | Open |
| Repair the `oncall-responder` image so AI on-call can run | Platform | #442 (diagnostics) | Open |

## Evidence
- Failed run: https://github.com/240103175-rgb/zannote/actions/runs/50057171528
- Successful run after the fix: https://github.com/240103175-rgb/zannote/actions/runs/50064091541
- Issue: https://github.com/240103175-rgb/zannote/issues/411
- Fix: https://github.com/240103175-rgb/zannote/pull/412
