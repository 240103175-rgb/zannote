"""Polar.sh payments: hosted checkout + Standard-Webhooks-signed subscription events."""

from __future__ import annotations

import base64
from typing import Any

import httpx

from app.core.config import Settings
from app.core.resilience import CircuitBreaker, RetryableError, RetryPolicy, resilient
from app.core.security import verify_standard_webhook
from app.models import Plan

API = {"sandbox": "https://sandbox-api.polar.sh", "production": "https://api.polar.sh"}
_breaker = CircuitBreaker("polar", failure_threshold=5, reset_after_s=60)


class PolarRejectedError(Exception):
    """Polar answered 4xx: a wrong token or product id, not a passing outage."""

    def __init__(self, status: int, reasons: list[str] | None = None) -> None:
        super().__init__(f"polar {status}")
        self.status = status
        self.reasons = reasons or []


def _reasons(r: httpx.Response) -> list[str]:
    """Fields Polar rejected (#315): `loc:type` only, never the input (it can be the email)."""
    try:
        detail = r.json().get("detail")
    except ValueError:
        return []
    if isinstance(detail, list):
        out = []
        for d in detail[:5]:
            if isinstance(d, dict):
                loc = ".".join(str(x) for x in d.get("loc", []))
                out.append(f"{loc}:{d.get('type', '?')}"[:120])
        return out
    if isinstance(detail, str):
        return [detail[:120]]
    return []


def ready(settings: Settings) -> bool:
    """Can checkout start at all? Test mode always; real modes need the token and both products."""
    if settings.polar_mode == "fake":
        return True
    return bool(
        settings.polar_access_token.get_secret_value()
        and settings.polar_product_pro
        and settings.polar_product_team
    )


def product_for(settings: Settings, plan: Plan) -> str:
    return settings.polar_product_pro if plan == Plan.pro else settings.polar_product_team


def plan_for_product(settings: Settings, product_id: str) -> Plan | None:
    if product_id and product_id == settings.polar_product_pro:
        return Plan.pro
    if product_id and product_id == settings.polar_product_team:
        return Plan.team
    return None


async def create_checkout(
    settings: Settings, *, plan: Plan, user_id: str, email: str, utm_source: str | None
) -> str:
    if settings.polar_mode == "fake":
        return f"{settings.public_web_url}/billing/checkout?plan={plan.value}"
    body: dict[str, Any] = {
        "products": [product_for(settings, plan)],
        "customer_email": email,
        "success_url": f"{settings.public_web_url}/billing/success?checkout_id={{CHECKOUT_ID}}",
        "metadata": {"user_id": user_id, "plan": plan.value},
    }
    if utm_source:  # Polar rejects empty metadata strings (#315)
        body["metadata"]["utm_source"] = utm_source
    async with httpx.AsyncClient(
        base_url=API[settings.polar_mode],
        headers={"Authorization": f"Bearer {settings.polar_access_token.get_secret_value()}"},
    ) as c:

        async def _call() -> str:
            r = await c.post("/v1/checkouts/", json=body)
            if r.status_code == 429 or r.status_code >= 500:
                raise RetryableError(f"polar {r.status_code}")
            if r.status_code >= 400:
                raise PolarRejectedError(r.status_code, _reasons(r))
            return str(r.json()["url"])

        return await resilient(
            "polar", _call, policy=RetryPolicy(attempts=2, timeout_s=8), breaker=_breaker
        )


def verify_webhook(settings: Settings, headers: dict[str, str], body: bytes) -> bool:
    # Polar's SDK keys HMAC with the raw secret bytes; Standard Webhooks expects base64.
    secret = base64.b64encode(settings.polar_webhook_secret.get_secret_value().encode()).decode()
    return verify_standard_webhook(
        secret,
        headers.get("webhook-id", ""),
        headers.get("webhook-timestamp", ""),
        body,
        headers.get("webhook-signature", ""),
    )


async def cancel_subscription(settings: Settings, subscription_id: str, *, cancel: bool) -> None:
    """Set (or clear) cancel-at-period-end on a Polar subscription."""
    async with httpx.AsyncClient(
        base_url=API[settings.polar_mode],
        headers={"Authorization": f"Bearer {settings.polar_access_token.get_secret_value()}"},
    ) as c:

        async def _call() -> None:
            r = await c.patch(
                f"/v1/subscriptions/{subscription_id}", json={"cancel_at_period_end": cancel}
            )
            if r.status_code == 429 or r.status_code >= 500:
                raise RetryableError(f"polar {r.status_code}")
            r.raise_for_status()

        await resilient(
            "polar", _call, policy=RetryPolicy(attempts=2, timeout_s=8), breaker=_breaker
        )
