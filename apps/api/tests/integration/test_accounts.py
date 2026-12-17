"""Email+password accounts, profile, session revocation, test-mode billing, sharing."""

from __future__ import annotations

import uuid
from typing import Any

import pytest

pytestmark = pytest.mark.integration


def _email() -> str:
    return f"acc{uuid.uuid4().hex[:10]}@test.kz"


async def register(client: Any, email: str | None = None, pw: str = "s3cret-pass") -> Any:
    r = await client.post(
        "/v1/auth/register",
        json={"email": email or _email(), "password": pw, "display_name": "Айгерим"},
    )
    assert r.status_code == 201, r.text
    return r.json()


def bearer(session: dict[str, Any]) -> dict[str, str]:
    return {"Authorization": f"Bearer {session['token']}"}


async def test_providers_lists_password_login(client: Any) -> None:
    r = await client.get("/v1/auth/providers")
    assert r.status_code == 200
    assert r.json()["password"] is True


async def test_register_login_and_me(client: Any) -> None:
    email = _email()
    s = await register(client, email.upper())  # email is normalised to lower case
    assert s["user"]["email"] == email
    assert s["user"]["has_password"] is True
    assert "zn_session" in client.cookies or s["token"]

    r = await client.post("/v1/auth/login", json={"email": email, "password": "s3cret-pass"})
    assert r.status_code == 200, r.text
    me = (await client.get("/v1/me", headers=bearer(r.json()))).json()
    assert me["display_name"] == "Айгерим" and me["plan"] == "free"


async def test_register_duplicate_email_conflicts(client: Any) -> None:
    email = _email()
    await register(client, email)
    r = await client.post(
        "/v1/auth/register", json={"email": email, "password": "another-pass", "display_name": "X"}
    )
    assert r.status_code == 409 and r.json()["detail"] == "email_taken"


async def test_register_validates_input(client: Any) -> None:
    short = await client.post(
        "/v1/auth/register", json={"email": _email(), "password": "short", "display_name": "X"}
    )
    assert short.status_code == 422
    bad = await client.post(
        "/v1/auth/register",
        json={"email": "not-an-email", "password": "long-enough", "display_name": "X"},
    )
    assert bad.status_code == 422


async def test_wrong_password_and_unknown_email_look_the_same(client: Any) -> None:
    email = _email()
    await register(client, email)
    wrong = await client.post("/v1/auth/login", json={"email": email, "password": "nope-nope"})
    unknown = await client.post("/v1/auth/login", json={"email": _email(), "password": "nope"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == {"detail": "invalid_credentials"}


async def test_profile_update(client: Any) -> None:
    h = bearer(await register(client))
    r = await client.patch("/v1/me", json={"display_name": "  Ерлан  ", "locale": "kk"}, headers=h)
    assert r.status_code == 200
    assert r.json()["display_name"] == "Ерлан" and r.json()["locale"] == "kk"


async def test_interface_language_is_kept_on_the_account(client: Any) -> None:
    """#323: the selector's choice follows the user to another device; answers keep `locale`."""
    h = bearer(await register(client))
    assert (await client.get("/v1/me", headers=h)).json()["ui_lang"] is None
    r = await client.patch("/v1/me", json={"ui_lang": "en"}, headers=h)
    assert r.status_code == 200 and r.json()["ui_lang"] == "en"
    me = (await client.get("/v1/me", headers=h)).json()
    assert me["ui_lang"] == "en" and me["locale"] == "ru"
    assert (await client.patch("/v1/me", json={"ui_lang": "de"}, headers=h)).status_code == 422


async def test_change_password_revokes_old_sessions(client: Any) -> None:
    email = _email()
    old = bearer(await register(client, email))
    bad = await client.post(
        "/v1/me/password",
        json={"current_password": "wrong-one", "new_password": "brand-new-pass"},
        headers=old,
    )
    assert bad.status_code == 400 and bad.json()["detail"] == "wrong_current_password"

    r = await client.post(
        "/v1/me/password",
        json={"current_password": "s3cret-pass", "new_password": "brand-new-pass"},
        headers=old,
    )
    assert r.status_code == 200
    new = bearer(r.json())
    assert (await client.get("/v1/me", headers=old)).status_code == 401
    assert (await client.get("/v1/me", headers=new)).status_code == 200
    login = await client.post("/v1/auth/login", json={"email": email, "password": "brand-new-pass"})
    assert login.status_code == 200


async def test_logout_everywhere(client: Any) -> None:
    old = bearer(await register(client))
    r = await client.post("/v1/auth/logout-all", headers=old)
    assert r.status_code == 200
    assert (await client.get("/v1/me", headers=old)).status_code == 401
    assert (await client.get("/v1/me", headers=bearer(r.json()))).status_code == 200


async def test_delete_account(client: Any) -> None:
    email = _email()
    h = bearer(await register(client, email))
    await client.post("/v1/notebooks", json={"title": "Удаляется"}, headers=h)
    mismatch = await client.post("/v1/me/delete", json={"confirm_email": "x@y.kz"}, headers=h)
    assert mismatch.status_code == 400
    r = await client.post("/v1/me/delete", json={"confirm_email": email}, headers=h)
    assert r.status_code == 204
    assert (await client.get("/v1/me", headers=h)).status_code == 401
    login = await client.post("/v1/auth/login", json={"email": email, "password": "s3cret-pass"})
    assert login.status_code == 401
    await register(client, email)  # the address is free again


async def test_plans_are_public(client: Any) -> None:
    r = await client.get("/v1/billing/plans")
    assert r.status_code == 200
    prices = {p["plan"]: p["price_kzt"] for p in r.json()["items"]}
    assert prices == {"free": 0, "pro": 3990, "team": 14990}


async def test_fake_checkout_activates_cancel_and_resume(client: Any) -> None:
    h = bearer(await register(client))
    sub = (await client.get("/v1/billing/subscription", headers=h)).json()
    assert sub["plan"] == "free" and sub["payment_mode"] == "fake" and sub["payments"] == []
    assert (await client.post("/v1/billing/cancel", headers=h)).status_code == 409

    checkout = await client.post("/v1/billing/checkout", json={"plan": "pro"}, headers=h)
    assert "/billing/checkout?plan=pro" in checkout.json()["checkout_url"]

    r = await client.post(
        "/v1/billing/fake-checkout/confirm", json={"plan": "pro", "card_last4": "4242"}, headers=h
    )
    assert r.status_code == 200, r.text
    sub = r.json()
    assert sub["plan"] == "pro" and sub["status"] == "active"
    assert sub["current_period_end"] is not None
    assert sub["payments"][0]["amount_kzt"] == 3990 and sub["payments"][0]["card_last4"] == "4242"

    usage = (await client.get("/v1/billing/usage", headers=h)).json()
    assert usage["plan"] == "pro" and usage["notebooks_limit"] == 50

    cancelled = (await client.post("/v1/billing/cancel", headers=h)).json()
    assert cancelled["cancel_at_period_end"] is True and cancelled["plan"] == "pro"
    resumed = (await client.post("/v1/billing/resume", headers=h)).json()
    assert resumed["cancel_at_period_end"] is False

    team = await client.post(
        "/v1/billing/fake-checkout/confirm", json={"plan": "team", "card_last4": "1111"}, headers=h
    )
    assert team.json()["plan"] == "team" and len(team.json()["payments"]) == 2


async def test_fake_checkout_rejects_bad_card(client: Any) -> None:
    h = bearer(await register(client))
    r = await client.post(
        "/v1/billing/fake-checkout/confirm", json={"plan": "pro", "card_last4": "42"}, headers=h
    )
    assert r.status_code == 422


async def test_share_links_and_members(client: Any) -> None:
    owner = bearer(await register(client))
    guest = bearer(await register(client))
    nb = (await client.post("/v1/notebooks", json={"title": "Общий"}, headers=owner)).json()
    link = (
        await client.post(
            f"/v1/notebooks/{nb['id']}/share-links", json={"role": "editor"}, headers=owner
        )
    ).json()
    links = (await client.get(f"/v1/notebooks/{nb['id']}/share-links", headers=owner)).json()
    assert [x["token"] for x in links["items"]] == [link["token"]]
    # only the owner sees or manages links
    assert (
        await client.get(f"/v1/notebooks/{nb['id']}/share-links", headers=guest)
    ).status_code == 404

    joined = await client.post(f"/v1/share-links/{link['token']}/accept", headers=guest)
    assert joined.status_code == 200 and joined.json()["role"] == "editor"
    members = (await client.get(f"/v1/notebooks/{nb['id']}/members", headers=owner)).json()
    assert sorted(m["role"] for m in members["items"]) == ["editor", "owner"]
    guest_id = next(m["user_id"] for m in members["items"] if m["role"] == "editor")

    revoke = await client.delete(
        f"/v1/notebooks/{nb['id']}/share-links/{link['token']}", headers=owner
    )
    assert revoke.status_code == 204
    third = bearer(await register(client))
    assert (
        await client.post(f"/v1/share-links/{link['token']}/accept", headers=third)
    ).status_code == 404

    owner_id = next(m["user_id"] for m in members["items"] if m["role"] == "owner")
    assert (
        await client.delete(f"/v1/notebooks/{nb['id']}/members/{owner_id}", headers=owner)
    ).status_code == 409
    leave = await client.delete(f"/v1/notebooks/{nb['id']}/members/{guest_id}", headers=guest)
    assert leave.status_code == 204
    assert (await client.get(f"/v1/notebooks/{nb['id']}", headers=guest)).status_code == 404


async def test_checkout_without_provider_config_says_so(client: Any) -> None:
    """#292: real mode without a Polar token/products answers 503, not a 500 from Polar's 401."""
    from app.core.config import get_settings
    from app.main import app

    h = bearer(await register(client))
    real = get_settings().model_copy(update={"polar_mode": "production"})
    app.dependency_overrides[get_settings] = lambda: real
    try:
        r = await client.post("/v1/billing/checkout", json={"plan": "pro"}, headers=h)
        assert r.status_code == 503 and r.json()["detail"] == "payments_not_configured"
        sub = (await client.get("/v1/billing/subscription", headers=h)).json()
        assert sub["payments_ready"] is False and sub["plan"] == "free"
    finally:
        app.dependency_overrides.pop(get_settings, None)
    sub = (await client.get("/v1/billing/subscription", headers=h)).json()
    assert sub["payments_ready"] is True and sub["payment_mode"] == "fake"
