from __future__ import annotations

from fastapi import APIRouter, Request, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy import text

from app.api.deps import SessionDep

router = APIRouter(tags=["ops"], include_in_schema=False)


@router.get("/healthz")
async def healthz() -> dict[str, str]:
    """Liveness: the process is up. Never touches dependencies."""
    return {"status": "ok"}


@router.get("/readyz")
async def readyz(request: Request, session: SessionDep, response: Response) -> dict[str, str]:
    """Readiness: DB and Redis reachable; pod is removed from Service endpoints otherwise."""
    checks = {"db": "ok", "redis": "ok"}
    try:
        await session.execute(text("SELECT 1"))
    except Exception:
        checks["db"] = "fail"
    try:
        await request.app.state.redis.ping()
    except Exception:
        checks["redis"] = "fail"
    if "fail" in checks.values():
        response.status_code = 503
    return checks


@router.get("/metrics")
async def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
