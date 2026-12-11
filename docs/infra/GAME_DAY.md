# Chaos game day plan (2 scenarios, before defense)

| # | Scenario | Command | Expected (proof to capture) |
|---|---|---|---|
| 1 | Kill an API pod during traffic | `kubectl -n zannote-prod delete pod -l app=api --wait=false` while `k6 run -e TIER=1k` runs against prod | PDB keeps ≥1 pod; readiness stops routing; 5xx stays < 1 %; new pod Ready < 60 s (screenshots: RED dashboard, `kubectl get pods -w`) |
| 2 | Gemini outage (503) | set `ZN_GEMINI_API_KEY` to an invalid key in **dev**, or add a NetworkPolicy blocking egress to `generativelanguage.googleapis.com` in prod for 5 min | circuit opens (`zn_circuit_open{integration="gemini_generate"}=1`), answers return `llm_unavailable` (no 5xx storm), `ExternalIntegrationCircuitOpen` pages the phone **< 2 min**, AI responder names Gemini as the root cause |
| 3 (optional) | DB connection saturation | `pgbench -c 380 -T 120` from a debug pod | `PostgresConnectionsSaturated` fires; RB5 works |

For each scenario record: alert fire time → phone receive time (Telegram timestamp), whether
the AI diagnosis was correct, and time to recovery. Write `postmortem-01.md` for one of them.
