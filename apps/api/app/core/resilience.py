"""Resilience primitives for every outbound call: timeout, retry w/ exp backoff + full jitter,
circuit breaker. Integrations must wrap calls with `resilient(...)`.
"""

from __future__ import annotations

import asyncio
import random
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

import httpx
from opentelemetry import trace
from prometheus_client import Counter, Gauge

tracer = trace.get_tracer(__name__)

EXTERNAL_CALLS = Counter("zn_external_calls_total", "Outbound calls", ["integration", "outcome"])
BREAKER_STATE = Gauge("zn_circuit_open", "1 if breaker open", ["integration"])


class CircuitOpenError(RuntimeError):
    def __init__(self, name: str) -> None:
        super().__init__(f"circuit '{name}' is open")
        self.name = name


class RetryableError(RuntimeError):
    """Raise from inside a call to force a retry (e.g. 429/5xx)."""


@dataclass
class CircuitBreaker:
    name: str
    failure_threshold: int = 5
    reset_after_s: float = 30.0
    _failures: int = 0
    _opened_at: float | None = None
    _clock: Callable[[], float] = field(default=time.monotonic, repr=False)

    def allow(self) -> bool:
        if self._opened_at is None:
            return True
        # half-open after the reset window: let a probe through
        return self._clock() - self._opened_at >= self.reset_after_s

    def record_success(self) -> None:
        self._failures = 0
        self._opened_at = None
        BREAKER_STATE.labels(self.name).set(0)

    def record_failure(self) -> None:
        self._failures += 1
        if self._failures >= self.failure_threshold:
            self._opened_at = self._clock()
            BREAKER_STATE.labels(self.name).set(1)

    @property
    def is_open(self) -> bool:
        return not self.allow()


@dataclass(frozen=True)
class RetryPolicy:
    attempts: int = 3
    base_delay_s: float = 0.2
    max_delay_s: float = 4.0
    timeout_s: float = 10.0

    def backoff(self, attempt: int) -> float:
        """Full jitter: uniform(0, min(cap, base * 2**attempt))."""
        ceiling = min(self.max_delay_s, self.base_delay_s * (2**attempt))
        return random.uniform(0, ceiling)  # noqa: S311 - jitter, not crypto


def _is_retryable(exc: BaseException) -> bool:
    if isinstance(exc, RetryableError | httpx.TransportError | asyncio.TimeoutError):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in {408, 425, 429, 500, 502, 503, 504}
    return False


async def resilient[T](
    name: str,
    call: Callable[[], Awaitable[T]],
    *,
    policy: RetryPolicy,
    breaker: CircuitBreaker | None = None,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> T:
    """Run `call` with timeout, retries and an optional circuit breaker."""
    with tracer.start_as_current_span(f"external.{name}") as span:
        for attempt in range(policy.attempts):
            if breaker is not None and not breaker.allow():
                EXTERNAL_CALLS.labels(name, "circuit_open").inc()
                span.set_attribute("circuit.open", True)
                raise CircuitOpenError(name)
            try:
                result = await asyncio.wait_for(call(), timeout=policy.timeout_s)
            except Exception as exc:
                if breaker is not None:
                    breaker.record_failure()
                retryable = _is_retryable(exc)
                last = attempt == policy.attempts - 1
                EXTERNAL_CALLS.labels(name, "retry" if retryable and not last else "error").inc()
                if not retryable or last:
                    span.record_exception(exc)
                    raise
                await sleep(policy.backoff(attempt))
                continue
            if breaker is not None:
                breaker.record_success()
            EXTERNAL_CALLS.labels(name, "ok").inc()
            span.set_attribute("attempts", attempt + 1)
            return result
    raise AssertionError("unreachable")  # pragma: no cover
