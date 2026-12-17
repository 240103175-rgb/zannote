"""Admin area (#265): access control, landing texts, plans, law library."""

from __future__ import annotations

import uuid
from typing import Any

from tests.integration.admin_auth import admin_headers

LAW = """Статья 1. Предмет закона
1. Настоящий закон регулирует отношения в сфере тестирования админки ZanNote.
Статья 2. Срок
1. Срок проверки не должен превышать 10 дней.
"""


async def login(client: Any, email: str | None = None) -> dict[str, str]:
    email = email or f"a{uuid.uuid4().hex[:8]}@test.kz"
    r = await client.post("/v1/auth/dev-login", json={"email": email})
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def test_only_admins_reach_the_admin_area(client: Any) -> None:
    user = await login(client)
    me = (await client.get("/v1/me", headers=user)).json()
    assert me["is_admin"] is False
    for method, path, body in (
        ("GET", "/v1/admin/stats", None),
        ("PUT", "/v1/admin/site/landing", {"values": {"hero_title": "x"}}),
        ("PUT", "/v1/admin/plans", {"items": []}),
        ("GET", "/v1/admin/library", None),
        ("POST", "/v1/admin/library", {"title": "Закон", "text": LAW}),
        ("PATCH", "/v1/admin/library/labor-code", {"hidden": True}),
    ):
        r = await client.request(method, path, json=body, headers=user)
        assert r.status_code == 403, (path, r.text)
        assert r.json()["detail"] == "admin_only"
    assert (await client.get("/v1/admin/stats")).status_code == 401

    admin = await admin_headers(client)
    assert (await client.get("/v1/me", headers=admin)).json()["is_admin"] is True
    stats = (await client.get("/v1/admin/stats", headers=admin)).json()
    assert stats["users"] >= 2 and "answers" in stats and "paid_subscriptions" in stats


async def test_landing_texts_round_trip_and_are_public(client: Any) -> None:
    admin = await admin_headers(client)
    r = await client.put(
        "/v1/admin/site/landing",
        json={"values": {"hero_title": "  Новый заголовок  ", "announcement": ""}},
        headers=admin,
    )
    assert r.status_code == 200, r.text
    assert r.json()["landing"] == {"hero_title": "Новый заголовок"}  # empty = default
    public = (await client.get("/v1/site/content")).json()
    assert public["landing"]["hero_title"] == "Новый заголовок"

    bad = await client.put(
        "/v1/admin/site/landing", json={"values": {"script": "<b>"}}, headers=admin
    )
    assert bad.status_code == 422
    long = await client.put(
        "/v1/admin/site/landing", json={"values": {"cta_label": "x" * 61}}, headers=admin
    )
    assert long.status_code == 422
    await client.put("/v1/admin/site/landing", json={"values": {}}, headers=admin)
    assert (await client.get("/v1/site/content")).json()["landing"] == {}


async def test_plan_limits_from_the_admin_apply_to_quotas(client: Any) -> None:
    admin = await admin_headers(client)
    default = {"plan": "free", "price_kzt": 0, "questions": 50, "notebooks": 3, "reviews": 3}
    try:
        r = await client.put(
            "/v1/admin/plans", json={"items": [{**default, "notebooks": 1}]}, headers=admin
        )
        assert r.status_code == 200, r.text
        free = next(p for p in r.json()["items"] if p["plan"] == "free")
        assert free["notebooks"] == 1
        plans = (await client.get("/v1/billing/plans")).json()["items"]
        assert next(p for p in plans if p["plan"] == "free")["notebooks"] == 1

        user = await login(client)
        assert (await client.get("/v1/billing/usage", headers=user)).json()["notebooks_limit"] == 1
        first = await client.post("/v1/notebooks", json={"title": "1"}, headers=user)
        assert first.status_code == 201
        second = await client.post("/v1/notebooks", json={"title": "2"}, headers=user)
        assert second.status_code == 402
    finally:
        await client.put("/v1/admin/plans", json={"items": [default]}, headers=admin)


async def test_admin_adds_hides_and_renames_a_library_law(client: Any) -> None:
    admin = await admin_headers(client)
    r = await client.post(
        "/v1/admin/library",
        json={"title": "Закон о тестах", "summary": "Сроки проверки.", "text": LAW},
        headers=admin,
    )
    assert r.status_code == 201, r.text
    law = next(i for i in r.json()["items"] if i["title"] == "Закон о тестах")
    assert law["custom"] and law["status"] == "ready" and law["chunk_count"] >= 1
    dup = await client.post(
        "/v1/admin/library", json={"title": "Ещё раз", "text": LAW}, headers=admin
    )
    assert dup.status_code == 409

    public = (await client.get("/v1/library")).json()["items"]
    assert any(i["slug"] == law["slug"] and i["ready"] for i in public)
    user = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "t"}, headers=user)).json()["id"]
    added = await client.post(
        f"/v1/notebooks/{nb}/sources/library", json={"slug": law["slug"]}, headers=user
    )
    assert added.status_code == 201, added.text
    assert added.json()["status"] == "ready" and added.json()["kind"] == "text"
    # the copy is marked as a library law, so contract review never takes it for the contract
    assert added.json()["uri"] == f"library:{law['slug']}"

    edited = await client.patch(
        f"/v1/admin/library/{law['slug']}",
        json={"title": "Закон о проверках", "hidden": True},
        headers=admin,
    )
    assert edited.status_code == 200
    row = next(i for i in edited.json()["items"] if i["slug"] == law["slug"])
    assert row["title"] == "Закон о проверках" and row["hidden"]
    public = (await client.get("/v1/library")).json()["items"]
    assert all(i["slug"] != law["slug"] for i in public), "hidden laws are not offered"
    nb2 = (await client.post("/v1/notebooks", json={"title": "t2"}, headers=user)).json()["id"]
    hidden = await client.post(
        f"/v1/notebooks/{nb2}/sources/library", json={"slug": law["slug"]}, headers=user
    )
    assert hidden.status_code == 404
    missing = await client.patch("/v1/admin/library/nope", json={"hidden": True}, headers=admin)
    assert missing.status_code == 404

    both = await client.post(
        "/v1/admin/library",
        json={"title": "x" * 5, "text": LAW, "url": "https://adilet.zan.kz/rus/docs/K1"},
        headers=admin,
    )
    assert both.status_code == 422
    not_adilet = await client.post(
        "/v1/admin/library", json={"title": "Сайт", "url": "https://example.com/law"}, headers=admin
    )
    assert not_adilet.status_code == 422


async def test_admin_needs_its_own_login_not_just_a_session(client: Any) -> None:
    """#319: an admin's ordinary session cannot change the site without the admin login."""
    admin = await admin_headers(client)
    session_only = {"Authorization": admin["Authorization"]}
    r = await client.get("/v1/admin/stats", headers=session_only)
    assert r.status_code == 401 and r.json()["detail"] == "admin_reauth_required"
    r = await client.get("/v1/admin/session", headers=session_only)
    assert r.status_code == 401
    assert (await client.get("/v1/admin/session", headers=admin)).status_code == 200

    # the admin token is not a user session, and a user session is not an admin token
    forged = {"Authorization": f"Bearer {admin['X-Admin-Token']}"}
    assert (await client.get("/v1/me", headers=forged)).status_code == 401
    swapped = {**session_only, "X-Admin-Token": admin["Authorization"][7:]}
    assert (await client.get("/v1/admin/stats", headers=swapped)).status_code == 401

    # another user's session with the admin's token: the token is bound to its user
    other = await login(client)
    stolen = {**other, "X-Admin-Token": admin["X-Admin-Token"]}
    assert (await client.get("/v1/admin/stats", headers=stolen)).status_code == 403


async def test_admin_login_checks_password_and_admin_list(client: Any) -> None:
    await admin_headers(client)  # sets the admin's password
    bad = await client.post(
        "/v1/admin/login", json={"email": "admin@test.kz", "password": "wrong-password"}
    )
    assert bad.status_code == 401 and bad.json()["detail"] == "invalid_credentials"
    assert "zn_admin" not in bad.cookies

    email = f"u{uuid.uuid4().hex[:8]}@test.kz"
    body = {"email": email, "password": "user-password-1", "display_name": "U"}
    assert (await client.post("/v1/auth/register", json=body)).status_code == 201
    client.cookies.clear()
    r = await client.post("/v1/admin/login", json={"email": email, "password": body["password"]})
    assert r.status_code == 403 and r.json()["detail"] == "admin_only"
    assert "zn_admin" not in r.cookies
    client.cookies.clear()


async def test_sign_out_everywhere_ends_the_admin_login(client: Any) -> None:
    admin = await admin_headers(client)
    r = await client.post("/v1/auth/logout-all", headers=admin)
    assert r.status_code == 200
    fresh = {
        "Authorization": f"Bearer {r.json()['token']}",
        "X-Admin-Token": admin["X-Admin-Token"],
    }
    client.cookies.clear()
    stats = await client.get("/v1/admin/stats", headers=fresh)
    assert stats.status_code == 401 and stats.json()["detail"] == "admin_reauth_required"
    r = await client.delete("/v1/admin/session")
    assert r.status_code == 204
