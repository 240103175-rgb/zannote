"""The signed-in home (#290): own data only, latest review only, decided findings drop out."""

from __future__ import annotations

import uuid
from typing import Any

import pytest

pytestmark = pytest.mark.integration

LAW = """Глава 6. Рабочее время
Статья 68. Нормальная продолжительность рабочего времени
1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.
"""
CONTRACT = """ТРУДОВОЙ ДОГОВОР
1. Рабочее время
1.1. Работник работает 48 часов в неделю.
1.2. Стороны обязуются не разглашать коммерческую тайну.
"""


async def login(client: Any) -> dict[str, str]:
    r = await client.post("/v1/auth/dev-login", json={"email": f"d{uuid.uuid4().hex[:8]}@test.kz"})
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def notebook(client: Any, h: dict[str, str], title: str) -> tuple[str, str]:
    nb = (await client.post("/v1/notebooks", json={"title": title}, headers=h)).json()["id"]
    await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Трудовой кодекс", "text": LAW},
        headers=h,
    )
    contract = await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": f"Договор {title}", "text": CONTRACT},
        headers=h,
    )
    return nb, contract.json()["id"]


async def test_dashboard_counts_attention_and_activity(client: Any) -> None:
    h, other = await login(client), await login(client)
    empty = (await client.get("/v1/dashboard", headers=h)).json()
    assert (empty["notebooks"], empty["attention"], empty["activity"]) == (0, [], [])

    nb, contract = await notebook(client, h, "Кадры")
    await client.post(f"/v1/notebooks/{nb}/questions", json={"text": "Сколько часов?"}, headers=h)
    reviews = f"/v1/notebooks/{nb}/reviews"
    first = (await client.post(reviews, json={"source_id": contract}, headers=h)).json()
    second = (await client.post(reviews, json={"source_id": contract}, headers=h)).json()
    assert first["status"] == second["status"] == "done"

    d = (await client.get("/v1/dashboard", headers=h)).json()
    assert (d["notebooks"], d["sources"], d["questions"], d["reviews"]) == (1, 2, 1, 2)
    # only the latest review of the contract counts: a re-run never doubles the numbers
    assert (d["open_conflicts"], d["open_not_covered"]) == (1, 1)
    assert {a["review_id"] for a in d["attention"]} == {second["id"]}
    top = d["attention"][0]
    assert top["verdict"] == "conflict" and top["source_title"] == "Договор Кадры"
    assert top["notebook_id"] == nb and top["path"] == "1. Рабочее время > п. 1.1"
    kinds = [a["kind"] for a in d["activity"]]
    assert set(kinds) == {"question", "source", "review"}
    assert d["activity"] == sorted(d["activity"], key=lambda a: a["created_at"], reverse=True)
    q = next(a for a in d["activity"] if a["kind"] == "question")
    assert q["title"] == "Сколько часов?" and q["answer_id"] is not None

    # a decision takes the finding off the list
    url = f"{reviews}/{second['id']}/findings/{top['finding_id']}"
    assert (await client.patch(url, json={"decision": "accepted"}, headers=h)).status_code == 200
    d = (await client.get("/v1/dashboard", headers=h)).json()
    assert (d["open_conflicts"], d["open_not_covered"]) == (0, 1)
    assert top["finding_id"] not in {a["finding_id"] for a in d["attention"]}

    # someone else sees nothing of it; a deleted notebook disappears; guests get 401
    theirs = (await client.get("/v1/dashboard", headers=other)).json()
    assert (theirs["notebooks"], theirs["attention"], theirs["activity"]) == (0, [], [])
    assert (await client.delete(f"/v1/notebooks/{nb}", headers=h)).status_code == 204
    gone = (await client.get("/v1/dashboard", headers=h)).json()
    assert (gone["notebooks"], gone["sources"], gone["open_not_covered"], gone["activity"]) == (
        0,
        0,
        0,
        [],
    )
    assert (await client.get("/v1/dashboard")).status_code == 401
