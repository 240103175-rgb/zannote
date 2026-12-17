"""Contract studio 2 (#352): dashboard actions, analytics, comparison, original files, exports."""

from __future__ import annotations

import io
import zipfile
from typing import Any

import pytest
from docx import Document

from tests.integration.test_reviews import login
from tests.integration.test_studio import CONTRACT, by_path, make

pytestmark = pytest.mark.integration


async def test_dashboard_rename_star_archive_trash_restore(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h)
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}"
    r = await client.patch(base, json={"title": "Бухгалтер 2026", "favorite": True}, headers=h)
    assert r.status_code == 200 and r.json()["title"] == "Бухгалтер 2026" and r.json()["favorite"]

    async def ids(**params: str) -> list[str]:
        items = (await client.get("/v1/reviews", params=params, headers=h)).json()["items"]
        return [x["id"] for x in items]

    assert await ids(view="favorites") == [review["id"]]
    assert await ids(q="бухгалтер") == [review["id"]] and await ids(q="аренда") == []
    assert await ids(contract_type="employment") == [review["id"]]
    await client.patch(base, json={"archived": True}, headers=h)
    assert await ids() == [] and await ids(view="archived") == [review["id"]]
    assert (await client.delete(base, headers=h)).status_code == 204
    assert await ids(view="archived") == [] and await ids(view="trash") == [review["id"]]
    restored = await client.post(f"{base}/restore", headers=h)
    assert restored.status_code == 200 and restored.json()["deleted_at"] is None
    # a renamed review keeps the document's title too, and "" goes back to it
    back = await client.patch(base, json={"title": ""}, headers=h)
    assert back.json()["title"] is None and back.json()["source_title"] == "Трудовой договор № 5"
    actions = [e["action"] for e in (await client.get(f"{base}/events", headers=h)).json()["items"]]
    assert {"rename", "archive", "delete", "restore_review"} <= set(actions)


async def test_reanalyze_cancel_and_viewer_rights(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h, mode="quick", perspective="employee")
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}"
    again = await client.post(f"{base}/reanalyze", headers=h)
    assert again.status_code == 202, again.text
    new = again.json()
    assert new["id"] != review["id"] and (new["mode"], new["perspective"]) == ("quick", "employee")
    # a finished review cannot be cancelled
    r = await client.post(f"{base}/cancel", headers=h)
    assert r.status_code == 409 and r.json()["detail"] == "review_not_running"


async def test_bookmarks_and_alternatives_shape(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h)
    hours = by_path(review, "п. 2.1")
    url = f"/v1/notebooks/{nb}/reviews/{review['id']}/findings/{hours['id']}"
    r = await client.patch(url, json={"bookmarked": True}, headers=h)
    assert r.status_code == 200
    again = by_path(r.json(), "п. 2.1")
    assert again["bookmarked"] is True and again["decision"] == "open"
    assert isinstance(again["alternatives"], list)
    cite = again["explanation"][0]["citations"][0]
    assert cite["source_added_at"] is not None


async def test_stats_count_stored_findings(client: Any) -> None:
    h = await login(client)
    empty = (await client.get("/v1/reviews/stats", headers=h)).json()
    assert empty["total"] == 0 and empty["completion_rate"] is None
    nb, review = await make(client, h)
    s = (await client.get("/v1/reviews/stats?days=0", headers=h)).json()
    assert (s["total"], s["done"], s["unfinished"]) == (1, 1, 1)
    assert s["by_severity"]["critical"] >= 1 and s["by_type"] == {"employment": 1}
    assert s["completion_rate"] == 0 and s["reviews_this_month"] == 1
    assert len(s["per_day"]) == 1 and s["per_day"][0][1] == 1
    hours = by_path(review, "п. 2.1")
    url = f"/v1/notebooks/{nb}/reviews/{review['id']}/findings/{hours['id']}"
    await client.patch(url, json={"decision": "accepted"}, headers=h)
    after = (await client.get("/v1/reviews/stats?days=0", headers=h)).json()
    assert after["completion_rate"] > 0 and after["by_decision"]["accepted"] == 1
    other = (await client.get("/v1/reviews/stats", headers=await login(client))).json()
    assert other["total"] == 0  # someone else's reviews never count


async def test_compare_documents_and_versions(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h)
    revised = CONTRACT.replace("300 000 тенге", "350 000 тенге").replace(
        "1.2. Работник обязан соблюдать трудовую дисциплину.\n", ""
    )
    src = await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Договор, редакция 2", "text": revised},
        headers=h,
    )
    left, right = f"source:{review['source_id']}", f"source:{src.json()['id']}"
    r = await client.get(f"/v1/notebooks/{nb}/compare?left={left}&right={right}", headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["summary"]["removed"] == 1 and body["summary"]["changed"] == 1
    pay = next(c for c in body["clauses"] if c["status"] == "changed")
    assert pay["changes"][0] == {
        "kind": "amount",
        "before": "300 000 тенге",
        "after": "350 000 тенге",
    }
    draft = f"draft:{review['id']}"
    v1 = f"version:{review['id']}:1"
    same = await client.get(f"/v1/notebooks/{nb}/compare?left={v1}&right={draft}", headers=h)
    assert same.status_code == 200 and same.json()["summary"]["changed"] == 0
    docx = await client.get(
        f"/v1/notebooks/{nb}/compare?left={left}&right={right}&format=docx", headers=h
    )
    assert docx.content[:2] == b"PK"
    # sides from another notebook, or junk, are refused
    nb2, other = await make(client, h)
    foreign = f"/v1/notebooks/{nb2}/compare?left={left}&right=source:{other['source_id']}"
    assert (await client.get(foreign, headers=h)).status_code == 404
    bad = await client.get(f"/v1/notebooks/{nb}/compare?left=file:x&right={right}", headers=h)
    assert bad.status_code == 422
    stranger = await login(client)
    url = f"/v1/notebooks/{nb}/compare?left={left}&right={right}"
    assert (await client.get(url, headers=stranger)).status_code == 404


async def test_original_file_is_kept_and_private(client: Any) -> None:
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "Файлы"}, headers=h)).json()["id"]
    doc = Document()
    doc.add_paragraph("1. Работник принимается на работу в качестве водителя.")
    buf = io.BytesIO()
    doc.save(buf)
    data = buf.getvalue()
    up = await client.post(
        f"/v1/notebooks/{nb}/sources/file",
        files={"file": ("dogovor.docx", data, "application/octet-stream")},
        headers=h,
    )
    assert up.status_code == 202, up.text
    url = f"/v1/notebooks/{nb}/sources/{up.json()['id']}/file"
    got = await client.get(url, headers=h)
    assert got.status_code == 200 and got.content == data
    assert got.headers["cache-control"] == "private, no-store"
    assert (await client.get(url, headers=await login(client))).status_code == 404


async def test_xlsx_and_report_options(client: Any) -> None:
    h = await login(client)
    nb, review = await make(client, h)
    base = f"/v1/notebooks/{nb}/reviews/{review['id']}"
    await client.post(f"{base}/comments", json={"body": "Обсудить с HR"}, headers=h)
    x = await client.get(f"{base}/export?format=xlsx", headers=h)
    assert x.status_code == 200
    sheet = zipfile.ZipFile(io.BytesIO(x.content)).read("xl/worksheets/sheet1.xml").decode()
    assert "9.5 × 6 = 57" in sheet and "<f>" not in sheet

    def text(content: bytes) -> str:
        return "\n".join(p.text for p in Document(io.BytesIO(content)).paragraphs)

    full = text((await client.get(f"{base}/export?format=report", headers=h)).content)
    assert "Обсудить с HR" in full and "История действий" in full
    short = await client.get(
        f"{base}/export?format=report&include=summary&include=findings", headers=h
    )
    body = text(short.content)
    assert "Обсудить с HR" not in body and "Предлагаемая редакция" not in body
    # the clean draft never carries comments or analysis
    assert "Обсудить с HR" not in text(
        (await client.get(f"{base}/export?format=docx", headers=h)).content
    )
