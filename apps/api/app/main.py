from __future__ import annotations

import time
import traceback
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from opentelemetry import trace
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.instrumentation.redis import RedisInstrumentor
from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
from prometheus_client import Histogram
from redis.asyncio import Redis

from app.api.routes import (
    admin,
    auth,
    billing,
    compare,
    dashboard,
    health,
    library,
    notebooks,
    questions,
    review_studio,
    reviews,
    saved,
    search,
    sources,
    telegram,
    visits,
)
from app.core.config import get_settings
from app.core.resilience import CircuitOpenError
from app.core.telemetry import configure_logging, configure_tracing
from app.db import get_engine

log = structlog.get_logger()
_UNLOGGED_ROUTES = frozenset({"/healthz", "/readyz", "/metrics"})
HTTP_LATENCY = Histogram(
    "zn_http_request_duration_seconds",
    "HTTP latency (RED)",
    ["method", "route", "status"],
    buckets=(0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10),
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if settings.env == "prod" and settings.dev_login_enabled:
        raise RuntimeError("ZN_DEV_LOGIN_ENABLED must be false in prod")
    app.state.redis = Redis.from_url(settings.redis_url)
    if settings.env != "test":
        from arq import create_pool
        from arq.connections import RedisSettings

        app.state.arq = await create_pool(RedisSettings.from_dsn(settings.redis_url))
    yield
    await app.state.redis.aclose()
    await get_engine().dispose()


def _trace_id() -> str:
    ctx = trace.get_current_span().get_span_context()
    return format(ctx.trace_id, "032x") if ctx.is_valid else uuid.uuid4().hex


def _where(exc: BaseException) -> str:
    """Deepest frame of our own code as `pkg/file.py:line function` (library frames say little).

    The exception message stays out of the log: it can hold user text.
    """
    frames = traceback.extract_tb(exc.__traceback__)
    ours = [f for f in frames if not any(m in f.filename for m in ("site-packages", "/lib/python"))]
    if not (ours or frames):
        return "unknown"
    f = (ours or frames)[-1]
    return f"{'/'.join(f.filename.split('/')[-2:])}:{f.lineno} {f.name}"


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)
    configure_tracing(settings)
    app = FastAPI(
        title="ZanNote API",
        version="1.0.0",
        summary="Source-grounded AI research notebooks for Kazakhstan law",
        lifespan=lifespan,
        openapi_url="/openapi.json",
    )

    # Registered before CORS so it sits inside it: Starlette's own 500 page is produced outside
    # every middleware, without CORS headers (the browser sees a network error) and unseen by
    # red_metrics (the canary's 5xx rate missed it).
    @app.middleware("http")
    async def unhandled_errors(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        try:
            return await call_next(request)
        except Exception as exc:
            tid = _trace_id()
            route = getattr(request.scope.get("route"), "path", "unmatched")
            log.error(
                "unhandled_error",
                method=request.method,
                route=route,
                error=type(exc).__name__,
                where=_where(exc),
                trace_id=tid,
            )
            return JSONResponse(
                {"detail": "internal_error", "trace_id": tid},
                status_code=500,
                headers={"X-Trace-Id": tid},
            )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.public_web_url],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def red_metrics(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        start = time.perf_counter()
        response = await call_next(request)
        route = request.scope.get("route")
        path = getattr(route, "path", "unmatched")
        elapsed = time.perf_counter() - start
        HTTP_LATENCY.labels(request.method, path, str(response.status_code)).observe(elapsed)
        if path not in _UNLOGGED_ROUTES:
            # One JSON line per request with the trace id, so Loki joins to Tempo (#448).
            # The route template is logged, never the raw path (ids, slugs) or the query.
            ctx = trace.get_current_span().get_span_context()
            log.info(
                "http_request",
                method=request.method,
                route=path,
                status=response.status_code,
                duration_ms=round(elapsed * 1000, 1),
                **({"trace_id": format(ctx.trace_id, "032x")} if ctx.is_valid else {}),
            )
        return response

    @app.exception_handler(CircuitOpenError)
    async def circuit_open(_: Request, exc: CircuitOpenError) -> JSONResponse:
        return JSONResponse({"detail": f"{exc.name}_unavailable"}, status_code=503)

    for module in (
        health,
        admin,
        auth,
        notebooks,
        sources,
        library,
        questions,
        reviews,
        review_studio,
        compare,
        search,
        saved,
        dashboard,
        billing,
        telegram,
        visits,
    ):
        app.include_router(module.router)
    app.include_router(review_studio.mine)

    FastAPIInstrumentor.instrument_app(app, excluded_urls="healthz,readyz,metrics")
    SQLAlchemyInstrumentor().instrument(  # type: ignore[no-untyped-call]
        engine=get_engine().sync_engine
    )
    RedisInstrumentor().instrument()  # type: ignore[no-untyped-call]
    HTTPXClientInstrumentor().instrument()  # type: ignore[no-untyped-call]
    return app


app = create_app()
