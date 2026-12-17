"""Durable run state + execution trace (SQLite; one file per orchestrator host, backed up to S3).

Every node execution is an event row with timings, outcome, tokens and dollar cost, so a run
can be resumed after a crash and the FinOps dashboard can compute $/feature.
"""

from __future__ import annotations

import json
import sqlite3
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS run (
  id TEXT PRIMARY KEY, issue INTEGER, kind TEXT, title TEXT, source TEXT,
  status TEXT, node TEXT, branch TEXT, pr_url TEXT, preview_url TEXT,
  dev_iterations INTEGER DEFAULT 0, tokens INTEGER DEFAULT 0, cost_usd REAL DEFAULT 0,
  created_at REAL, updated_at REAL, context TEXT DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS event (
  id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT REFERENCES run(id), node TEXT,
  outcome TEXT, started_at REAL, finished_at REAL, tokens INTEGER, cost_usd REAL, detail TEXT
);
CREATE INDEX IF NOT EXISTS ix_event_run ON event(run_id);
"""


@dataclass
class Run:
    id: str
    issue: int | None
    kind: str
    title: str
    source: str
    status: str = "running"
    node: str = "intake"
    branch: str | None = None
    pr_url: str | None = None
    preview_url: str | None = None
    dev_iterations: int = 0
    tokens: int = 0
    cost_usd: float = 0.0
    context: dict[str, Any] = field(default_factory=dict)


class Store:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        # the phone bot opens the store in the main thread and drives each run in its own
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)

    def create(self, kind: str, title: str, source: str, context: dict[str, Any]) -> Run:
        run = Run(
            id=uuid.uuid4().hex[:12], issue=None, kind=kind, title=title, source=source, context=context
        )
        now = time.time()
        self.db.execute(
            "INSERT INTO run (id, issue, kind, title, source, status, node, created_at, updated_at,"
            " context) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (
                run.id,
                None,
                kind,
                title,
                source,
                run.status,
                run.node,
                now,
                now,
                json.dumps(context, ensure_ascii=False),
            ),
        )
        self.db.commit()
        return run

    def save(self, run: Run) -> None:
        self.db.execute(
            "UPDATE run SET issue=?, status=?, node=?, branch=?, pr_url=?, preview_url=?,"
            " dev_iterations=?, tokens=?, cost_usd=?, updated_at=?, context=? WHERE id=?",
            (
                run.issue,
                run.status,
                run.node,
                run.branch,
                run.pr_url,
                run.preview_url,
                run.dev_iterations,
                run.tokens,
                run.cost_usd,
                time.time(),
                json.dumps(run.context, ensure_ascii=False),
                run.id,
            ),
        )
        self.db.commit()

    def load(self, run_id: str) -> Run:
        r = self.db.execute("SELECT * FROM run WHERE id=?", (run_id,)).fetchone()
        if r is None:
            raise KeyError(run_id)
        data = dict(r)
        data["context"] = json.loads(data["context"] or "{}")
        for k in ("created_at", "updated_at"):
            data.pop(k)
        return Run(**data)

    def event(
        self,
        run_id: str,
        node: str,
        outcome: str,
        started: float,
        tokens: int,
        cost: float,
        detail: dict[str, Any],
    ) -> None:
        self.db.execute(
            "INSERT INTO event (run_id, node, outcome, started_at, finished_at, tokens, cost_usd,"
            " detail) VALUES (?,?,?,?,?,?,?,?)",
            (
                run_id,
                node,
                outcome,
                started,
                time.time(),
                tokens,
                cost,
                json.dumps(detail, ensure_ascii=False)[:20_000],
            ),
        )
        self.db.commit()

    def events(self, run_id: str) -> list[dict[str, Any]]:
        rows = self.db.execute("SELECT * FROM event WHERE run_id=? ORDER BY id", (run_id,))
        return [dict(r) for r in rows]

    def runs(self) -> list[dict[str, Any]]:
        return [dict(r) for r in self.db.execute("SELECT * FROM run ORDER BY created_at")]
