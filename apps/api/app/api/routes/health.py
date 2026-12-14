from __future__ import annotations

import structlog
from fastapi import APIRouter, Request, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy import text

from app.api.deps import SessionDep

router = APIRouter(tags=["ops"], include_in_schema=False)
log = structlog.get_logger()


def _sqlstate(exc: BaseException) -> str | None:
    """SQLSTATE code of a DB error (a 5-char code, never message text or data)."""
    seen: BaseException | None = exc
    for _ in range(4):
        if seen is None:
            return None
        code = getattr(seen, "sqlstate", None) or getattr(seen, "pgcode", None)
        if isinstance(code, str):
            return code
        seen = getattr(seen, "orig", None) or seen.__cause__
    return None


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
    except Exception as exc:
        checks["db"] = "fail"
        cause = getattr(exc, "orig", None) or exc.__cause__
        log.warning(
            "readyz_check_failed",
            check="db",
            error=type(exc).__name__,
            driver_error=type(cause.__cause__ or cause).__name__ if cause else None,
            sqlstate=_sqlstate(exc),
        )
    try:
        await request.app.state.redis.ping()
    except Exception as exc:
        checks["redis"] = "fail"
        log.warning("readyz_check_failed", check="redis", error=type(exc).__name__)
    if "fail" in checks.values():
        response.status_code = 503
    return checks


@router.get("/metrics")
async def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
