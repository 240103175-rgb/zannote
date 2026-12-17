"""Contract Intelligence Studio API (#346) against real Postgres (fake judge, no network)."""

from __future__ import annotations

import uuid
from typing import Any

import pytest

from tests.integration.test_reviews import login

pytestmark = pytest.mark.integration

LAW = """Глава 4. Трудовой договор
Статья 28. Содержание трудового договора
1. Трудовой договор должен содержать: место выполнения работы; дату начала работы.

Глава 6. Рабочее время
Статья 68. Нормальная продолжительность рабочего времени
1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.
"""

CONTRACT = """ТРУДОВОЙ ДОГОВОР № 5
1. Общие положения
1.1. Работодатель принимает работника на должность бухгалтера.
1.2. Работник обязан соблюдать трудовую дисциплину.
2. Рабочее время
2.1. Режим работы: с 09:00 до 19:00, перерыв на обед 30 минут, шестидневная рабочая неделя.
2.2. Стороны действуют добросовестно и уважают друг друга.
3. Оплата
3.1. Работнику устанавливается должностной оклад 300 000 тенге в месяц.
"""


async def make(client: Any, h: dict[str, str], **body: Any) -> tuple[str, dict[str, Any]]:
    nb = (await client.post("/v1/notebooks", json={"title": "Студия"}, headers=h)).json()["id"]
    await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Трудовой кодекс РК", "text": LAW},
        headers=h,
    )
    src = await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Трудовой договор № 5", "text": CONTRACT},
        headers=h,
    )
    r = await client.post(
        f"/v1/notebooks/{nb}/reviews", json={"source_id": src.json()["id"], **body}, headers=h
    )
    assert r.status_code == 202, r.text
    return nb, r.json()


def by_path(review: dict[str, Any], tail: str) -> dict[str, Any]:
    return next(f for f in review["findings"] if f["path"].endswith(tail))


async def test_schedule_conflict_is_proved_by_arithmetic(client: Any) -> None:
    h = await login(client)
    _, review = await make(client, h)
    assert review["status"] == "done" and review["stage"] == "done"
    assert (review["contract_type"], review["mode"]) == ("employment", "comprehensive")
    hours = by_path(review, "п. 2.1")
    assert hours["verdict"] == "conflict" and hours["severity"] == "critical"
    assert hours["category"] == "working_time" and hours["confidence"] == "high"
    weekly = next(c for c in hours["calculations"] if c["key"] == "weekly_hours")
    assert (weekly["value"], weekly["limit"], weekly["diff"]) == (57, 40, 17)
    cite = hours["explanation"][0]["citations"][0]
    assert "Статья 68" in cite["path"] and str(cite["chunk_id"]) == weekly["limit_chunk_id"]


async def test_missing_provisions_are_backed_by_a_norm(client: Any) -> None:
    h = await login(client)
    _, review = await make(client, h)
    missing = [f for f in review["findings"] if f["kind"] == "missing"]
    keys = {f["path"] for f in missing}
    assert {"workplace", "start_date"} <= keys
    # "pay" is in the contract and nothing requires "liability" in this law: not reported
    assert "pay" not in keys and "liability" not in keys
    assert review["missing"] == len(missing)
    place = next(f for f in missing if f["path"] == "workplace")
    assert place["clause_text"] == "" and "[укажите адрес места работы]" in place["suggestion"]
    assert place["needs_info"] == "укажите адрес места работы"
    assert "Статья 28" in place["explanation"][0]["citations"][0]["path"]


async def test_quick_mode_skips_plain_clauses_and_missing_pass(client: Any) -> None:
    h = await login(client)
    _, review = await make(client, h, mode="quick", perspective="employee")
    assert (review["mode"], review["perspective"]) == ("quick", "employee")
    assert by_path(review, "п. 2.2")["category"] == "skipped"
    assert by_path(review, "п. 2.1")["verdict"] == "conflict"
    assert not [f for f in review["findings"] if f["kind"] == "missing"]


async def test_bad_mode_and_user_type_are_validated(client: Any) -> None:
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "x"}, headers=h)).json()["id"]
    r = await client.post(
        f"/v1/notebooks/{nb}/reviews",
        json={"source_id": str(uuid.uuid4()), "mode": "turbo"},
        headers=h,
    )
    assert r.status_code == 422
    _, review = await make(client, h, contract_type="service")
    assert review["contract_type"] == "service" and review["type_set_by_user"] is True


async def test_decisions_draft_versions_restore(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h)
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}"
    versions = (await client.get(f"{base}/versions", headers=h)).json()["items"]
    assert [(v["n"], v["kind"]) for v in versions] == [(1, "initial")]

    hours = by_path(review, "п. 2.1")
    r = await client.patch(f"{base}/findings/{hours['id']}", json={"decision": "edited"}, headers=h)
    assert r.status_code == 422 and r.json()["detail"] == "edited_text_required"
    new = "2.1. Режим работы: с 09:00 до 18:00, перерыв 1 час, пятидневная рабочая неделя."
    r = await client.patch(
        f"{base}/findings/{hours['id']}",
        json={"decision": "edited", "edited_text": new},
        headers=h,
    )
    assert r.status_code == 200
    draft = (await client.get(f"{base}/draft", headers=h)).json()
    assert draft["original"] == CONTRACT and new in draft["draft"]
    assert "с 09:00 до 19:00" not in draft["draft"]

    missing = [f["id"] for f in review["findings"] if f["kind"] == "missing"]
    r = await client.post(
        f"{base}/findings/bulk", json={"finding_ids": missing, "decision": "accepted"}, headers=h
    )
    assert r.status_code == 200
    stranger = [missing[0], str(uuid.uuid4())]
    r = await client.post(
        f"{base}/findings/bulk", json={"finding_ids": stranger, "decision": "dismissed"}, headers=h
    )
    assert r.status_code == 404
    draft = (await client.get(f"{base}/draft", headers=h)).json()["draft"]
    assert "[укажите адрес места работы]" in draft
    # #364: the counters follow every decision and are the same on reload and in the list
    st = (await client.get(base, headers=h)).json()["stats"]
    first = review["stats"]
    assert first["issues_decided"] == 0 and first["issues"] == first["issues_open"]
    assert st["issues_decided"] == 1 + len(missing) and st["issues"] == first["issues"]
    assert st["findings"] == len(review["findings"]) == st["clauses"] + st["missing"]
    listed = (await client.get(f"/v1/notebooks/{nb}/reviews", headers=h)).json()["items"]
    assert next(x for x in listed if x["id"] == review["id"])["stats"] == st
    versions = (await client.get(f"{base}/versions", headers=h)).json()["items"]
    assert [v["kind"] for v in versions] == ["bulk", "edit", "initial"]

    r = await client.post(f"{base}/versions/1/restore", headers=h)
    assert r.status_code == 200
    assert all(f["decision"] == "open" for f in r.json()["findings"])
    assert r.json()["stats"]["issues_decided"] == 0
    versions = (await client.get(f"{base}/versions", headers=h)).json()["items"]
    assert (versions[0]["n"], versions[0]["kind"], versions[0]["label"]) == (4, "restore", "1")
    v4 = (await client.get(f"{base}/versions/4", headers=h)).json()
    assert v4["text"] == CONTRACT
    v2 = (await client.get(f"{base}/versions/2", headers=h)).json()
    assert new in v2["text"]
    renamed = await client.patch(f"{base}/versions/2", json={"label": "Для юриста"}, headers=h)
    assert renamed.json()["label"] == "Для юриста"
    assert (await client.post(f"{base}/versions/99/restore", headers=h)).status_code == 404

    events = (await client.get(f"{base}/events", headers=h)).json()["items"]
    assert [e["action"] for e in events][:3] == ["restore", "bulk", "decision"]


async def test_comments_are_editable_by_their_author_only(client: Any) -> None:
    h, editor = await login(client), await login(client)
    nb, review = await make(client, h)
    link = (
        await client.post(f"/v1/notebooks/{nb}/share-links", json={"role": "editor"}, headers=h)
    ).json()
    await client.post(f"/v1/share-links/{link['token']}/accept", headers=editor)
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}"
    hours = by_path(review, "п. 2.1")
    r = await client.post(
        f"{base}/comments",
        json={"body": "Уточнить у HR", "finding_id": hours["id"], "quote": "с 09:00 до 19:00"},
        headers=h,
    )
    assert r.status_code == 201 and r.json()["mine"] is True
    cid = r.json()["id"]
    seen = (await client.get(f"{base}/comments", headers=editor)).json()["items"]
    assert len(seen) == 1 and seen[0]["mine"] is False and seen[0]["quote"] == "с 09:00 до 19:00"
    r = await client.patch(f"{base}/comments/{cid}", json={"body": "чужое"}, headers=editor)
    assert r.status_code == 403
    r = await client.patch(f"{base}/comments/{cid}", json={"resolved": True}, headers=h)
    assert r.json()["resolved"] is True
    bad = await client.post(
        f"{base}/comments", json={"body": "x", "finding_id": str(uuid.uuid4())}, headers=h
    )
    assert bad.status_code == 404
    assert (await client.delete(f"{base}/comments/{cid}", headers=editor)).status_code == 403
    assert (await client.delete(f"{base}/comments/{cid}", headers=h)).status_code == 204


async def test_exports(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h)
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}/export"
    docx = await client.get(f"{base}?format=docx", headers=h)
    assert docx.status_code == 200 and docx.content[:2] == b"PK"
    assert "attachment" in docx.headers["content-disposition"]
    report = await client.get(f"{base}?format=report", headers=h)
    assert report.status_code == 200 and report.content[:2] == b"PK"
    csv = await client.get(f"{base}?format=csv", headers=h)
    text = csv.content.decode("utf-8-sig")
    assert text.startswith("ord,path,kind,verdict") and "9.5 × 6 = 57" in text
    assert (await client.get(f"{base}?format=docx&version=7", headers=h)).status_code == 404
    assert (await client.get(f"{base}?format=odt", headers=h)).status_code == 422


async def test_studio_routes_hide_foreign_reviews(client: Any) -> None:
    h, other = await login(client), await login(client)
    nb, review = await make(client, h)
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}"
    for path in ("/draft", "/versions", "/versions/1", "/comments", "/events", "/export"):
        assert (await client.get(base + path, headers=other)).status_code == 404, path
    nb2, _ = await make(client, other)
    foreign = f"/v1/notebooks/{nb2}/reviews/{review['id']}"
    assert (await client.get(f"{foreign}/draft", headers=other)).status_code == 404
    r = await client.patch(foreign, json={"contract_type": "lease"}, headers=other)
    assert r.status_code == 404
    mine = (await client.get("/v1/reviews", headers=h)).json()["items"]
    assert [x["id"] for x in mine] == [review["id"]]
    assert mine[0]["notebook_title"] == "Студия" and mine[0]["by_severity"]["critical"] >= 1
    r = await client.patch(base, json={"contract_type": "lease"}, headers=h)
    assert r.json()["contract_type"] == "lease" and r.json()["type_set_by_user"] is True
