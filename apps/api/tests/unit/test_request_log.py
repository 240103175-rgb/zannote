"""Every request writes one JSON `http_request` log line that carries the trace id (#448).

Without it Loki has no trace_id for normal traffic, so logs cannot be joined to Tempo traces.
"""

import re
from typing import Any

import httpx
import pytest

from app import main
from app.main import create_app


class _Recorder:
    def __init__(self) -> None:
        self.events: list[dict[str, Any]] = []

    def info(self, event: str, **kw: Any) -> None:
        self.events.append({"event": event, **kw})


async def test_request_log_carries_trace_id_and_route_template(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = create_app()

    @app.get("/__probe/{item_id}")
    async def probe(item_id: str) -> dict[str, str]:
        return {"ok": item_id}

    rec = _Recorder()
    monkeypatch.setattr(main, "log", rec)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as c:
        r = await c.get("/__probe/secret-id")
        await c.get("/healthz")
    assert r.status_code == 200
    req = [e for e in rec.events if e["event"] == "http_request"]
    assert len(req) == 1, rec.events  # /healthz is not logged
    line = req[0]
    assert line["route"] == "/__probe/{item_id}"  # template, never the raw path
    assert "secret-id" not in str(line)
    assert line["method"] == "GET" and line["status"] == 200
    assert isinstance(line["duration_ms"], float)
    assert re.fullmatch(r"[0-9a-f]{32}", line["trace_id"])
