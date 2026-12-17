"""OTel identity and sampling follow the semantic conventions (otel-instrumentation skill review)."""

from __future__ import annotations

import pytest
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.sampling import ALWAYS_ON

from app.core import telemetry
from app.core.config import Settings


def test_tracer_provider_is_always_on_with_semconv_resource(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OTEL_RESOURCE_ATTRIBUTES", "service.version=abc1234,k8s.pod.name=api-0")
    captured: dict[str, TracerProvider] = {}
    monkeypatch.setattr(trace, "set_tracer_provider", lambda p: captured.setdefault("p", p))
    settings = Settings(env="dev", otel_endpoint="")
    telemetry.configure_tracing(settings)
    provider = captured["p"]
    attrs = provider.resource.attributes
    assert provider.sampler is ALWAYS_ON  # a traceparent with sampled=0 cannot switch tracing off
    assert attrs["deployment.environment.name"] == "dev"
    assert attrs["service.namespace"] == "zannote"
    assert attrs["service.version"] == "abc1234"  # from the Helm-provided env
    assert attrs["k8s.pod.name"] == "api-0"
