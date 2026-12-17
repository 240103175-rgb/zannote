"""Acquisition funnel (#284): visit -> signup -> activated -> Day-7, per source."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select

from app.db import get_sessionmaker
from app.models import AppUser, Visit
from tests.integration.admin_auth import admin_headers

LAW = """Статья 1. Срок отпуска
1. Отпуск работника составляет двадцать четыре календарных дня.
"""


async def visit(client: Any, **utm: str) -> str:
    vid = str(uuid.uuid4())
    r = await client.post("/v1/visits", json={"visitor_id": vid, **utm})
    assert r.status_code == 204, r.text
    return vid


async def register(client: Any, visitor_id: str | None, email: str | None = None) -> dict[str, str]:
    email = email or f"f{uuid.uuid4().hex[:10]}@test.kz"
    body = {"email": email, "password": "test-password-1", "display_name": "Тест"}
    r = await client.post("/v1/auth/register", json={**body, "visitor_id": visitor_id})
    assert r.status_code == 201, r.text
    client.cookies.clear()
    return {"Authorization": f"Bearer {r.json()['token']}", "email": email}


async def rows(client: Any) -> dict[str, dict[str, int]]:
    auth = await admin_headers(client)
    out = await client.get("/v1/admin/funnel", headers=auth)
    assert out.status_code == 200, out.text
    return {i["source"]: i for i in out.json()["items"]}


async def test_funnel_counts_each_step_per_source(client: Any) -> None:
    src = f"dm{uuid.uuid4().hex[:6]}"
    first = await visit(client, utm_source=src.upper(), utm_content="hr")
    await visit(client, utm_source=src)
    user = await register(client, first)
    row = (await rows(client))[src]
    assert (row["visits"], row["signups"], row["activated"]) == (2, 1, 0)
    assert row["d7_eligible"] == 0  # too young to measure, not "0 % returned"

    auth = {"Authorization": user["Authorization"]}
    nb = (await client.post("/v1/notebooks", json={"title": "n"}, headers=auth)).json()["id"]
    await client.post(
        f"/v1/notebooks/{nb}/sources/text", json={"title": "Закон", "text": LAW}, headers=auth
    )
    question = {"text": "Сколько дней отпуск работника?"}
    a = await client.post(f"/v1/notebooks/{nb}/questions", json=question, headers=auth)
    assert a.json()["status"] == "ok", a.text
    assert (await rows(client))[src]["activated"] == 1

    # ten days later: old enough for Day-7; today's question counts as the return
    async with get_sessionmaker()() as s:
        row_user = await s.scalar(select(AppUser).where(AppUser.email == user["email"]))
        assert row_user is not None
        row_user.created_at = datetime.now(UTC) - timedelta(days=10)
        await s.commit()
    row = (await rows(client))[src]
    assert (row["d7_eligible"], row["d7_returned"]) == (1, 1)


async def test_first_touch_is_kept(client: Any) -> None:
    vid = await visit(client, utm_source="first")
    again = {"visitor_id": vid, "utm_source": "second"}
    assert (await client.post("/v1/visits", json=again)).status_code == 204
    async with get_sessionmaker()() as s:
        saved = await s.get(Visit, uuid.UUID(vid))
        assert saved is not None and saved.utm_source == "first"


async def test_team_and_deleted_accounts_are_left_out(client: Any) -> None:
    src = f"own{uuid.uuid4().hex[:6]}"
    gone = await register(client, await visit(client, utm_source=src))
    auth = {"Authorization": gone["Authorization"]}
    r = await client.post("/v1/me/delete", json={"confirm_email": gone["email"]}, headers=auth)
    assert r.status_code == 204, r.text
    client.cookies.clear()
    team_visit = await visit(client, utm_source=src)
    await rows(client)  # creates the admin account
    async with get_sessionmaker()() as s:
        admin = await s.scalar(select(AppUser).where(AppUser.email == "admin@test.kz"))
        assert admin is not None
        admin.visitor_id = uuid.UUID(team_visit)
        await s.commit()
    row = (await rows(client))[src]
    assert (row["visits"], row["signups"]) == (1, 0)


async def test_signup_without_a_visit_is_untracked(client: Any) -> None:
    before = (await rows(client)).get("untracked", {"signups": 0})["signups"]
    await register(client, None)
    assert (await rows(client))["untracked"]["signups"] == before + 1


async def test_funnel_is_admin_only_and_visits_are_validated(client: Any) -> None:
    user = await register(client, None)
    auth = {"Authorization": user["Authorization"]}
    assert (await client.get("/v1/admin/funnel", headers=auth)).status_code == 403
    bad = await client.post("/v1/visits", json={"visitor_id": "not-a-uuid"})
    assert bad.status_code == 422
    long = {"visitor_id": str(uuid.uuid4()), "utm_source": "x" * 65}
    assert (await client.post("/v1/visits", json=long)).status_code == 422


async def test_test_and_course_accounts_are_left_out(client: Any) -> None:
    """#467: CI smoke accounts and university/course domains are not external users."""
    src = f"int{uuid.uuid4().hex[:6]}"
    tag = uuid.uuid4().hex[:8]
    for email in (f"smoke-{tag}@zannote.kz", f"e2e-{tag}@test.kz", f"s{tag}@stu.sdu.edu.kz"):
        await register(client, await visit(client, utm_source=src), email)
    await register(client, await visit(client, utm_source=src))
    row = (await rows(client))[src]
    assert row["signups"] == 1
