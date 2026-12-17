"""OpenTelemetry traces + structured JSON logs correlated with trace_id/user_id.

Logs intentionally never include request bodies or document text (PII rule in AGENTS.md).
"""

from __future__ import annotations

import logging
import sys
from collections.abc import MutableMapping
from contextvars import ContextVar
from typing import Any

import structlog
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.sdk.trace.sampling import ALWAYS_ON

from app.core.config import Settings

current_user_id: ContextVar[str | None] = ContextVar("current_user_id", default=None)

_REDACT_KEYS = {"email", "text", "question", "content", "token", "authorization", "password"}


def _add_trace_context(
    _: Any, __: str, event: MutableMapping[str, Any]
) -> MutableMapping[str, Any]:
    ctx = trace.get_current_span().get_span_context()
    if ctx.is_valid:
        event["trace_id"] = format(ctx.trace_id, "032x")
        event["span_id"] = format(ctx.span_id, "016x")
    uid = current_user_id.get()
    if uid:
        event["user_id"] = uid
    return event


def _redact(_: Any, __: str, event: MutableMapping[str, Any]) -> MutableMapping[str, Any]:
    for key in list(event):
        if key.lower() in _REDACT_KEYS:
            event[key] = "[redacted]"
    return event


def configure_logging(level: str) -> None:
    logging.basicConfig(format="%(message)s", stream=sys.stdout, level=level)
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True),
            _add_trace_context,
            _redact,
            structlog.processors.dict_tracebacks,
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.getLevelName(level)),
        cache_logger_on_first_use=True,
    )


def configure_tracing(settings: Settings) -> None:
    # Resource.create also merges OTEL_RESOURCE_ATTRIBUTES, which the Helm chart fills with
    # service.version (image tag), service.instance.id and the k8s pod attributes.
    resource = Resource.create(
        {
            "service.name": settings.service_name,
            "service.namespace": "zannote",
            "deployment.environment.name": settings.env,
            "deployment.environment": settings.env,  # pre-1.27 name, kept for existing queries
        }
    )
    # Explicit AlwaysOn: the default ParentBased sampler lets any caller switch tracing off with
    # a `traceparent` header whose sampled flag is 0. Sampling belongs in the collector.
    provider = TracerProvider(resource=resource, sampler=ALWAYS_ON)
    if settings.otel_endpoint:
        from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter

        provider.add_span_processor(
            BatchSpanProcessor(OTLPSpanExporter(endpoint=settings.otel_endpoint, insecure=True))
        )
    trace.set_tracer_provider(provider)


log = structlog.get_logger()
