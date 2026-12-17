"""Subscription lifecycle (#392): the plan and its limits follow signed Polar webhooks only.

Every step posts a Standard-Webhooks-signed event the way Polar's sandbox does and then reads
what the user really gets: the plan from /v1/billing/usage (which drives every quota) and the
subscription shown on the account page. No payment is made anywhere.
"""

from __future__ import annotations

import base64
import json
import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.core.security import sign_standard_webhook

pytestmark = pytest.mark.integration
SECRET = base64.b64encode(b"whsec_dev").decode()


async def login(client: Any) -> tuple[dict[str, str], str]:
    r = await client.post("/v1/auth/dev-login", json={"email": f"b{uuid.uuid4().hex[:8]}@test.kz"})
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    return h, (await client.get("/v1/me", headers=h)).json()["id"]


def _iso(days: float) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).isoformat()


class Polar:
    """Sends signed subscription events for one user and one Polar subscription."""

    def __init__(self, client: Any, user_id: str) -> None:
        self.client, self.user_id = client, user_id
        self.sub_id = f"sub_{uuid.uuid4().hex[:10]}"

    async def send(
        self,
        event: str,
        *,
        product: str = "prod_pro",
        status: str = "active",
        period_end: str | None = None,
        cancel: bool = False,
        modified_at: str | None = None,
        created_at: str | None = None,
        never_modified: bool = False,
        event_id: str | None = None,
        ts: int | None = None,
        signature: str | None = None,
    ) -> Any:
        data = {
            "id": self.sub_id,
            "status": status,
            "product_id": product,
            "metadata": {"user_id": self.user_id},
            "current_period_end": period_end or _iso(30),
            "cancel_at_period_end": cancel,
            "created_at": created_at or datetime.now(UTC).isoformat(),
            # Polar sends modified_at: null for an object that was never modified (#429)
            "modified_at": None if never_modified else modified_at or datetime.now(UTC).isoformat(),
        }
        body = json.dumps({"type": event, "data": data}).encode()
        eid = event_id or f"evt_{uuid.uuid4().hex}"
        stamp = str(ts if ts is not None else int(time.time()))
        headers = {
            "webhook-id": eid,
            "webhook-timestamp": stamp,
            "webhook-signature": signature or sign_standard_webhook(SECRET, eid, stamp, body),
            "content-type": "application/json",
        }
        return await self.client.post("/v1/webhooks/polar", content=body, headers=headers)


async def state(client: Any, h: dict[str, str]) -> tuple[str, int, str, bool]:
    usage = (await client.get("/v1/billing/usage", headers=h)).json()
    sub = (await client.get("/v1/billing/subscription", headers=h)).json()
    return usage["plan"], usage["reviews_limit"], sub["status"], sub["cancel_at_period_end"]


async def test_full_subscription_lifecycle(client: Any) -> None:
    h, uid = await login(client)
    polar = Polar(client, uid)
    assert await state(client, h) == ("free", 3, "none", False)

    # checkout started, payment not taken yet: nothing is granted
    assert (await polar.send("subscription.created", status="incomplete")).status_code == 200
    assert (await state(client, h))[0] == "free"

    # payment succeeded
    await polar.send("subscription.active")
    assert await state(client, h) == ("pro", 50, "active", False)

    # upgrade, then downgrade (same Polar subscription, another product)
    await polar.send("subscription.updated", product="prod_team")
    assert (await state(client, h))[:2] == ("team", 300)
    await polar.send("subscription.updated", product="prod_pro")
    assert (await state(client, h))[:2] == ("pro", 50)

    # renewal payment failed: paid features stop
    await polar.send("subscription.updated", status="past_due")
    assert (await state(client, h))[:3] == ("free", 3, "none")
    # the card was fixed and the renewal went through: a new period
    await polar.send("subscription.updated", period_end=_iso(60))
    assert await state(client, h) == ("pro", 50, "active", False)

    # cancelled at period end: still paid until then, and the account page says so
    await polar.send("subscription.canceled", cancel=True, period_end=_iso(5))
    assert await state(client, h) == ("pro", 50, "active", True)
    # ...resumed before the end
    await polar.send("subscription.uncanceled", period_end=_iso(5))
    assert await state(client, h) == ("pro", 50, "active", False)

    # cancelled again and the period ended: back to free without any further event
    await polar.send("subscription.canceled", cancel=True, period_end=_iso(-1))
    assert (await state(client, h))[:2] == ("free", 3)

    # revoked (refund / immediate end)
    await polar.send("subscription.revoked", status="canceled", period_end=_iso(-1))
    assert (await state(client, h))[:3] == ("free", 3, "none")


async def test_duplicate_replay_and_forged_events_change_nothing(client: Any) -> None:
    h, uid = await login(client)
    polar = Polar(client, uid)
    r = await polar.send("subscription.active", event_id="evt_once_" + uid)
    assert r.json() == {"ok": True, "duplicate": False}
    # Polar retries the same delivery: acknowledged, not applied twice
    again = await polar.send("subscription.revoked", status="canceled", event_id="evt_once_" + uid)
    assert again.json()["duplicate"] is True
    assert (await state(client, h))[0] == "pro"
    # a captured event replayed later (old timestamp) and a forged signature are refused
    old = await polar.send("subscription.revoked", status="canceled", ts=int(time.time()) - 3600)
    assert old.status_code == 401
    forged = await polar.send("subscription.revoked", status="canceled", signature="v1,AAAA")
    assert forged.status_code == 401
    assert (await state(client, h))[0] == "pro"


async def test_unknown_products_and_users_grant_nothing(client: Any) -> None:
    h, uid = await login(client)
    polar = Polar(client, uid)
    assert (await polar.send("subscription.active", product="prod_unknown")).status_code == 200
    assert (await state(client, h))[0] == "free"
    stranger = Polar(client, str(uuid.uuid4()))
    assert (await stranger.send("subscription.active")).status_code == 200
    assert (await state(client, h))[0] == "free"


async def test_an_older_event_delivered_late_does_not_undo_a_newer_one(client: Any) -> None:
    """Polar does not promise delivery order: a retried 'active' must not revive a revoked plan."""
    h, uid = await login(client)
    polar = Polar(client, uid)
    t0 = datetime.now(UTC)
    await polar.send("subscription.active", modified_at=t0.isoformat())
    await polar.send(
        "subscription.revoked",
        status="canceled",
        period_end=_iso(-1),
        modified_at=(t0 + timedelta(minutes=5)).isoformat(),
    )
    late = await polar.send(
        "subscription.updated", modified_at=(t0 + timedelta(minutes=1)).isoformat()
    )
    assert late.status_code == 200
    assert (await state(client, h))[0] == "free"


async def test_a_late_created_event_without_modified_at_does_not_revive_a_revoked_plan(
    client: Any,
) -> None:
    """subscription.created has modified_at: null; when retried after a revoke it is older (#429)."""
    h, uid = await login(client)
    polar = Polar(client, uid)
    t0 = datetime.now(UTC)
    await polar.send("subscription.created", created_at=t0.isoformat(), never_modified=True)
    await polar.send(
        "subscription.revoked",
        status="canceled",
        period_end=_iso(-1),
        created_at=t0.isoformat(),
        modified_at=(t0 + timedelta(minutes=5)).isoformat(),
    )
    late = await polar.send(
        "subscription.created",
        created_at=t0.isoformat(),
        never_modified=True,
        event_id=f"evt_retry_{uuid.uuid4().hex}",
    )
    assert late.status_code == 200
    assert (await state(client, h))[0] == "free"


async def test_returning_from_checkout_grants_nothing(client: Any) -> None:
    """The plan never changes because the browser came back from the payment page."""
    h, _ = await login(client)
    r = await client.post("/v1/billing/checkout", json={"plan": "pro"}, headers=h)
    assert r.status_code in (200, 503)  # 503 = payments not configured in this environment
    assert (await state(client, h))[0] == "free"
