# Orchestrator: graph-engineered agent loop

Code: `agents/orchestrator/` (custom deterministic state-graph runner; no framework lock-in).
Agents: headless **Claude Code** (`claude -p --output-format json`) in an isolated **git worktree**
per run (`.orchestrator/worktrees/<branch>`). Swapping in Codex/OpenCode = implement `tools.Agent`.

```mermaid
flowchart LR
  intake[1. Intake and necessity validator] -->|reject / clarify| reply_user[Ask or push back]
  intake -->|approve| pm[2. PM and spec agent]
  pm --> eng_review[3. Architect / eng review]
  eng_review -->|bug| reproduce[3b. TDD: failing regression test]
  eng_review -->|feature| dev[4. Dev agent in isolated worktree]
  reproduce --> dev
  dev --> qa[5. QA + red-team security agent]
  qa -->|fail and budget left| dev
  qa -->|budget exhausted| escalate[Escalate to human]
  qa -->|all checks pass| deploy_dev[6. Auto-deploy to dev + PR evidence]
  deploy_dev --> await_approval{Human approval gate}
  await_approval -->|approved| promote_prod[7. Promote to prod]
```

## Guarantees (requirement 2.3) → where they are implemented
| Guarantee | Implementation |
|---|---|
| Durable run state + trace (stage timings, transitions, tokens, $) | `store.py`: SQLite `run` + `event` tables; `cli.py show <run>` dumps the trace |
| Hard budgets | `graph.Budget` (4 Dev↔QA iterations, 400k tokens without cache reads, $3/run); `next_node()` routes to **escalate** when exhausted, except after QA already passed |
| Isolated execution, zero pushes to main | `tools.Git.worktree()` branches from `origin/main`; `Git.push()` asserts branch ≠ main; branch protection on GitHub |
| GitHub issue traceability | `intake` creates a labeled issue (`feature`/`bug`, `ai-agent`, `phone-triggered`); commits say `Refs #N`; PR says `Closes #N` |
| Evidence-rich PRs | `nodes._pr_body()`: spec path, gate table (lint/test/contract), red-team findings, iterations, tokens, cost, preview URL |
| Necessity validation before dev tokens | `intake` uses the cheap model, can **reject** or **clarify** (reply goes back to the phone) |
| TDD bug loop | `reproduce` node: agent writes a test, orchestrator runs it and requires it to be **red**; `qa` requires it **green** |
| Red-team QA | `qa` node: deterministic gates + `zannote-redteam` subagent; any high finding = fail |
| Human approval gate | run pauses at `await_approval` (persisted); `/approve <run>` from Telegram resumes → `promote_prod` merges → Argo CD canary |

## Run it
```bash
cd agents && uv sync
export ORCH_REPO=$(git rev-parse --show-toplevel)   # needs: gh auth login, claude login
uv run python -m orchestrator.cli run "Добавь кнопку «Скопировать цитату» в просмотрщик" --source cli
uv run python -m orchestrator.cli show <run_id>
uv run python -m orchestrator.finops > ../docs/agents/FINOPS.md
```
Phone: `DEVBOT_TOKEN=… DEVBOT_ALLOWED_CHATS=<ids> GEMINI_API_KEY=… uv run python -m telegram_devbot.bot`
(voice → Gemini transcription → same graph). Setup: `docs/agents/TELEGRAM_BOT.ru.md`.

## Tests
`agents/tests/test_orchestrator.py` covers every edge, budget escalation (iterations / tokens / $),
pause-and-resume across a process restart, rejection without dev spend, crash recording, FinOps math.
