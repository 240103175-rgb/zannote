"""Side-effecting tools used by graph nodes: shell, git worktrees, GitHub (gh), headless agents.

Each is behind a small interface so tests use fakes and the runner can swap Claude Code for
Codex/OpenCode without touching the graph.
"""

from __future__ import annotations

import json
import re
import shlex
import subprocess
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol


@dataclass(frozen=True)
class ShellResult:
    code: int
    out: str

    @property
    def ok(self) -> bool:
        return self.code == 0


def sh(cmd: str | list[str], cwd: Path, timeout: int = 1800) -> ShellResult:
    args = shlex.split(cmd) if isinstance(cmd, str) else cmd
    try:
        p = subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return ShellResult(124, f"timeout after {timeout}s: {args[0]}")
    return ShellResult(p.returncode, (p.stdout + p.stderr)[-12_000:])


@dataclass(frozen=True)
class AgentResult:
    text: str
    tokens: int
    cost_usd: float
    ok: bool


class Agent(Protocol):
    def run(
        self, prompt: str, cwd: Path, *, tools: str, max_turns: int, model: str | None = None
    ) -> AgentResult: ...


class ClaudeCodeAgent:
    """Headless Claude Code (`claude -p`). Cost/tokens come from its JSON result."""

    def __init__(self, binary: str = "claude", default_model: str | None = None) -> None:
        self.binary = binary
        self.default_model = default_model

    def run(
        self, prompt: str, cwd: Path, *, tools: str, max_turns: int, model: str | None = None
    ) -> AgentResult:
        args = [
            self.binary,
            "-p",
            prompt,
            "--output-format",
            "json",
            "--max-turns",
            str(max_turns),
            "--permission-mode",
            "acceptEdits",
        ]
        if tools:
            args += ["--allowedTools", tools]
        if model or self.default_model:
            args += ["--model", str(model or self.default_model)]
        res = sh(args, cwd, timeout=3600)
        try:
            data: dict[str, Any] = json.loads(res.out[res.out.find("{") :])
        except ValueError:
            return AgentResult(res.out, 0, 0.0, False)
        usage = data.get("usage", {})
        tokens = sum(
            int(usage.get(k, 0))
            for k in (
                "input_tokens",
                "output_tokens",
                "cache_creation_input_tokens",
                "cache_read_input_tokens",
            )
        )
        return AgentResult(
            str(data.get("result", "")),
            tokens,
            float(data.get("total_cost_usd", 0.0)),
            data.get("subtype") == "success" and not data.get("is_error", False),
        )


def parse_json_block(text: str) -> dict[str, Any]:
    """Extract the last ```json``` block (or bare object) from an agent reply."""
    blocks = re.findall(r"```json\s*(\{.*?\})\s*```", text, re.S) or re.findall(r"(\{.*\})", text, re.S)
    if not blocks:
        return {}
    try:
        parsed: dict[str, Any] = json.loads(blocks[-1])
        return parsed
    except ValueError:
        return {}


class Git:
    def __init__(self, repo: Path, worktrees: Path) -> None:
        self.repo, self.worktrees = repo, worktrees

    def worktree(self, branch: str) -> Path:
        """Isolated execution: one git worktree per run, branched from origin/main."""
        path = self.worktrees / branch.replace("/", "_")
        if not path.exists():
            sh("git fetch origin main", self.repo)
            r = sh(["git", "worktree", "add", "-B", branch, str(path), "origin/main"], self.repo)
            if not r.ok:
                raise RuntimeError(r.out)
        return path

    def diff_stat(self, wt: Path) -> str:
        return sh("git diff --stat origin/main...HEAD", wt).out

    def push(self, wt: Path, branch: str) -> ShellResult:
        assert branch != "main", "agents never push to main"
        return sh(["git", "push", "-u", "origin", branch, "--force-with-lease"], wt)

    def remove(self, branch: str) -> None:
        sh(
            ["git", "worktree", "remove", "--force", str(self.worktrees / branch.replace("/", "_"))],
            self.repo,
        )


class GitHub:
    """Thin wrapper over the `gh` CLI. Labels drive the course's issue audit."""

    def __init__(self, repo: Path) -> None:
        self.repo = repo

    def create_issue(self, title: str, body: str, labels: list[str]) -> int:
        args = ["gh", "issue", "create", "--title", title, "--body", body]
        for label in labels:
            args += ["--label", label]
        out = sh(args, self.repo).out.strip()
        m = re.search(r"/issues/(\d+)", out)
        if not m:
            raise RuntimeError(f"gh issue create failed: {out}")
        return int(m.group(1))

    def comment(self, issue: int, body: str) -> None:
        sh(["gh", "issue", "comment", str(issue), "--body", body], self.repo)

    def label(self, issue: int, label: str) -> None:
        sh(["gh", "issue", "edit", str(issue), "--add-label", label], self.repo)

    def open_pr(self, wt: Path, branch: str, title: str, body: str, labels: list[str]) -> str:
        args = ["gh", "pr", "create", "--head", branch, "--base", "main", "--title", title, "--body", body]
        for label in labels:
            args += ["--label", label]
        out = sh(args, wt).out.strip()
        if "already exists" in out:
            out = sh(["gh", "pr", "view", branch, "--json", "url", "-q", ".url"], wt).out.strip()
        return out.splitlines()[-1] if out else ""

    def dispatch_dev_deploy(self, branch: str) -> ShellResult:
        r = sh(["gh", "workflow", "run", "deploy-dev.yml", "-f", f"ref={branch}"], self.repo)
        if not r.ok:
            return r
        run_id = ""
        for _ in range(20):  # the dispatched run takes a few seconds to appear
            time.sleep(3)
            run_id = sh(
                [
                    "gh",
                    "run",
                    "list",
                    "--workflow",
                    "deploy-dev.yml",
                    "--branch",
                    branch,
                    "--limit",
                    "1",
                    "--json",
                    "databaseId",
                    "-q",
                    ".[0].databaseId",
                ],
                self.repo,
            ).out.strip()
            if run_id.isdigit():
                break
        if not run_id.isdigit():
            return ShellResult(1, "deploy-dev run did not start")
        return sh(["gh", "run", "watch", run_id, "--exit-status"], self.repo, timeout=1800)

    def merge(self, branch: str) -> ShellResult:
        return sh(["gh", "pr", "merge", branch, "--squash", "--delete-branch"], self.repo)
