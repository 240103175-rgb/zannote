# ADR-0004: Custom deterministic state-graph orchestrator
Status: accepted · 2026-12-11

**Context.** We need durable runs, budgets, isolated worktrees, GitHub issue traceability and a
human approval pause that survives restarts, driven by headless CLI agents (Claude Code).

**Decision.** A small Python runner (`agents/orchestrator`): the graph is a transition table
(`EDGES`) plus a pure `next_node()`; state and events are persisted in SQLite; nodes shell out to
`claude -p --output-format json` inside `git worktree`s; the `gh` CLI handles issues and PRs.

**Consequences.** Every edge is unit-tested and every run is replayable from its event log;
no framework lock-in (LangGraph/Temporal). Trade-off: no built-in distributed workers. One
orchestrator host is enough for a team of four.
