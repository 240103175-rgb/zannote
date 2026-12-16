"""The side-effecting tools behind the graph (#299), with a fake shell."""

import json
import subprocess
from pathlib import Path
from typing import Any

import pytest

from orchestrator import nodes, tools
from orchestrator.tools import ClaudeCodeAgent, GitHub, ShellResult

REPLY = {
    "subtype": "success",
    "is_error": False,
    "result": "ok",
    "total_cost_usd": 0.4,
    "usage": {
        "input_tokens": 1_000,
        "output_tokens": 2_000,
        "cache_creation_input_tokens": 3_000,
        "cache_read_input_tokens": 900_000,
    },
}


def fake_process(monkeypatch: pytest.MonkeyPatch, stdout: str, stderr: str = "") -> None:
    def run(args: list[str], **_: Any) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(args, 0, stdout, stderr)

    monkeypatch.setattr(tools.subprocess, "run", run)


def ask(tmp_path: Path) -> tools.AgentResult:
    return ClaudeCodeAgent().run("p", tmp_path, tools="Read", max_turns=1)


def test_cache_reads_do_not_spend_the_token_budget(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    fake_process(monkeypatch, json.dumps(REPLY))
    r = ask(tmp_path)
    assert r.ok and r.tokens == 6_000
    assert r.cost_usd == 0.4  # the dollar budget still includes them


def test_agent_reply_survives_warnings_and_long_text(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    long = {**REPLY, "result": "x" * 50_000}
    fake_process(monkeypatch, json.dumps(long), stderr="warning: {something}")
    r = ask(tmp_path)
    assert r.ok and len(r.text) == 50_000


def test_dev_deploy_watches_the_run_it_started(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """A dispatched workflow runs on main, whatever branch it deploys."""
    calls: list[list[str]] = []
    listed = iter(["100", "100", "101"])  # before the dispatch, not there yet, the new run

    def sh(cmd: list[str], cwd: Path, timeout: int = 0) -> ShellResult:
        calls.append(cmd)
        return ShellResult(0, next(listed) if cmd[1:3] == ["run", "list"] else "")

    monkeypatch.setattr(tools, "sh", sh)
    monkeypatch.setattr(tools.time, "sleep", lambda _: None)
    assert GitHub(tmp_path).dispatch_dev_deploy("feature/1-x").ok
    assert all("feature/1-x" not in c for c in calls if c[1:3] == ["run", "list"])
    assert calls[-1][:4] == ["gh", "run", "watch", "101"]


def test_dev_node_installs_web_dependencies_once(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    web = tmp_path / "apps" / "web"
    web.mkdir(parents=True)
    ran: list[Any] = []

    def sh(cmd: Any, cwd: Path, timeout: int = 0) -> ShellResult:
        ran.append((cmd, cwd))
        (web / "node_modules").mkdir()
        return ShellResult(0, "")

    monkeypatch.setattr(nodes, "sh", sh)
    nodes.install_deps(tmp_path)
    nodes.install_deps(tmp_path)
    assert ran == [("npm ci", web)]
