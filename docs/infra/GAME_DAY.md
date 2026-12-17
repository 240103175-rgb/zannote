# Chaos game day plan (2 scenarios, before defense)

| # | Scenario | Command | Expected (proof to capture) |
|---|---|---|---|
| 1 | Kill an API pod during traffic | `bash scripts/evidence/gameday.sh pod-kill` (deletes **one** api pod while 5 req/s of real reads hit prod; `-l app=api` would delete all of them, and a PDB does not stop `kubectl delete`) | PDB keeps ≥1 pod; readiness stops routing; 5xx stays < 1 %; new pod Ready < 60 s (screenshots: RED dashboard, `kubectl get pods -w`) |
| 2 | Gemini outage (503) | `bash scripts/evidence/gameday.sh gemini-outage` (dev: pauses Argo CD auto-sync, points the api at a dead Gemini address, sends real questions, restores everything, also on Ctrl-C) | circuit opens (`zn_circuit_open{integration="gemini_generate"}=1`), answers return `llm_unavailable` (no 5xx storm), `ExternalIntegrationCircuitOpen` pages the phone **< 2 min**, AI responder names Gemini as the root cause |
| 3 (optional) | DB connection saturation | `pgbench -c 380 -T 120` from a debug pod | `PostgresConnectionsSaturated` fires; RB5 works |

For each scenario record: alert fire time → phone receive time (Telegram timestamp), whether
the AI diagnosis was correct, and time to recovery. Write `postmortem-01.md` for one of them.

Each run writes `docs/infra/gameday/<date>-<scenario>.md` with the measured timeline (fault → self-heal
or alert → Telegram). The script asks you for the Telegram receive time and whether the AI
responder named the right cause; add the screenshots, then write `postmortem-01.md` from it.
