"""An unhandled route error must reach the browser as JSON with CORS headers and be counted as a 5xx."""

import httpx
from prometheus_client import REGISTRY

from app.core.config import get_settings
from app.main import create_app


async def test_unhandled_error_is_json_with_cors_and_counted() -> None:
    app = create_app()

    @app.get("/__boom")
    async def boom() -> None:
        raise RuntimeError("secret document text must not leak")

    origin = get_settings().public_web_url
    labels = {"method": "GET", "route": "/__boom", "status": "500"}
    before = REGISTRY.get_sample_value("zn_http_request_duration_seconds_count", labels) or 0.0

    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        r = await c.get("/__boom", headers={"Origin": origin})

    assert r.status_code == 500
    body = r.json()
    assert body["detail"] == "internal_error"
    assert "secret" not in r.text
    assert r.headers["access-control-allow-origin"] == origin
    assert r.headers.get("x-trace-id") == body["trace_id"]
    after = REGISTRY.get_sample_value("zn_http_request_duration_seconds_count", labels) or 0.0
    assert after == before + 1


def test_where_points_at_our_code_not_the_library() -> None:
    from starlette.datastructures import State

    from app.main import _where

    def handler() -> None:
        _ = State().arq  # raises inside starlette

    try:
        handler()
    except AttributeError as exc:
        where = _where(exc)
    assert where.startswith("unit/test_unhandled_error.py:")
    assert where.endswith(" handler")
