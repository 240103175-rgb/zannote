"""App-wide search (#275): own data only, deleted notebooks hidden, literal patterns."""

from __future__ import annotations

import uuid
from typing import Any

import pytest

pytestmark = pytest.mark.integration

LAW = """Глава 6. Рабочее время
Статья 68. Нормальная продолжительность рабочего времени
1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.
"""
CONTRACT = "ТРУДОВОЙ ДОГОВОР\n1. Рабочее время\n1.1. Работник работает 48 часов в неделю.\n"


async def login(client: Any) -> dict[str, str]:
    r = await client.post("/v1/auth/dev-login", json={"email": f"s{uuid.uuid4().hex[:8]}@test.kz"})
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def test_search_finds_own_notebooks_documents_questions_reviews(client: Any) -> None:
    h, other = await login(client), await login(client)
    tag = uuid.uuid4().hex[:6]
    nb = (await client.post("/v1/notebooks", json={"title": f"Спор {tag}"}, headers=h)).json()["id"]
    await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Трудовой кодекс", "text": LAW},
        headers=h,
    )
    contract = (
        await client.post(
            f"/v1/notebooks/{nb}/sources/text",
            json={"title": f"Договор {tag}", "text": CONTRACT},
            headers=h,
        )
    ).json()["id"]
    asked = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": f"Сколько часов в неделю {tag}?"},
        headers=h,
    )
    assert asked.status_code in (200, 201), asked.text
    review = await client.post(
        f"/v1/notebooks/{nb}/reviews", json={"source_id": contract}, headers=h
    )
    assert review.status_code == 202

    r = await client.get("/v1/search", params={"q": tag.upper()}, headers=h)
    assert r.status_code == 200, r.text
    kinds = {i["kind"]: i for i in r.json()["items"]}
    assert set(kinds) == {"notebook", "source", "question", "review"}
    assert kinds["notebook"]["id"] == nb
    assert kinds["source"]["id"] == contract and kinds["source"]["notebook_title"] == f"Спор {tag}"
    assert kinds["question"]["answer_id"] is not None
    assert kinds["review"]["id"] == review.json()["id"]

    # someone else never sees it
    assert (await client.get("/v1/search", params={"q": tag}, headers=other)).json()["items"] == []
    # % and _ are literal, not wildcards
    assert (await client.get("/v1/search", params={"q": "%_"}, headers=h)).json()["items"] == []
    # a deleted notebook drops out with everything in it
    assert (await client.delete(f"/v1/notebooks/{nb}", headers=h)).status_code in (200, 204)
    assert (await client.get("/v1/search", params={"q": tag}, headers=h)).json()["items"] == []


async def test_search_needs_a_user_and_two_letters(client: Any) -> None:
    assert (await client.get("/v1/search", params={"q": "договор"})).status_code == 401
    h = await login(client)
    assert (await client.get("/v1/search", params={"q": "д"}, headers=h)).status_code == 422
