"""Orchestrator entry points.

uv run python -m orchestrator.cli run "Добавь экспорт ответа в PDF" --source cli
uv run python -m orchestrator.cli approve <run_id>
uv run python -m orchestrator.cli show <run_id>
uv run python -m orchestrator.cli graph            # mermaid diagram
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

from orchestrator.graph import MERMAID, Budget
from orchestrator.nodes import Ctx
from orchestrator.runner import Runner
from orchestrator.store import Run, Store
from orchestrator.tools import ClaudeCodeAgent, Git, GitHub


def build_runner(notify: object = None) -> Runner:
    repo = Path(os.environ.get("ORCH_REPO", Path(__file__).resolve().parents[2]))
    store = Store(Path(os.environ.get("ORCH_DB", repo / ".orchestrator" / "state.db")))
    ctx = Ctx(
        repo=repo,
        agent=ClaudeCodeAgent(),
        git=Git(repo, repo / ".orchestrator" / "worktrees"),
        gh=GitHub(repo),
        dev_url=os.environ.get("ORCH_DEV_URL", "https://dev.zannote.kz"),
    )
    budget = Budget(
        max_dev_iterations=int(os.environ.get("ORCH_MAX_ITER", 4)),
        max_tokens=int(os.environ.get("ORCH_MAX_TOKENS", 400_000)),
        max_cost_usd=float(os.environ.get("ORCH_MAX_COST", 3.0)),
    )

    def _print(run: Run, msg: str) -> None:
        print(f"[{run.id} #{run.issue} {run.node}] {msg}", flush=True)

    return Runner(store, ctx, budget, notify or _print)  # type: ignore[arg-type]


def main() -> None:
    p = argparse.ArgumentParser(prog="orchestrator")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("request")
    r.add_argument("--source", default="cli", choices=["cli", "phone", "alert"])
    a = sub.add_parser("approve")
    a.add_argument("run_id")
    a.add_argument("--decline", action="store_true")
    s = sub.add_parser("show")
    s.add_argument("run_id")
    sub.add_parser("graph")
    args = p.parse_args()
    if args.cmd == "graph":
        print(MERMAID)
        return
    runner = build_runner()
    if args.cmd == "run":
        runner.start(args.request, args.source)
    elif args.cmd == "approve":
        runner.approve(args.run_id, approved=not args.decline)
    elif args.cmd == "show":
        print(
            json.dumps(
                {"run": runner.store.load(args.run_id).__dict__, "events": runner.store.events(args.run_id)},
                ensure_ascii=False,
                indent=2,
                default=str,
            )
        )


if __name__ == "__main__":
    main()
