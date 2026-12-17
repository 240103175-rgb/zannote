"""Admin legal metadata validation and verified law versions (#407)."""

from __future__ import annotations

from typing import Any

from tests.integration.admin_auth import admin_headers
from tests.integration.test_admin import login
from tests.integration.test_admin_ops import law

ADILET = "https://adilet.zan.kz/rus/docs/K1500000414"
VERSION = {
    "label": "Редакция до изменений 2020 года",
    "effective_from": "2016-01-01",
    "effective_to": "2019-12-31",
    "amended_by": "Закон РК от 04.05.2020",
    "source_url": ADILET,
    "provenance": "adilet.zan.kz, архив редакций, проверено вручную",
    "content": "Статья 3. Метка\n1. Прежний текст статьи, проверенный по официальному источнику.",
}


async def _new_law(client: Any, admin: dict[str, str], title: str) -> str:
    added = await client.post(
        "/v1/admin/library", json={"title": title, "text": law()}, headers=admin
    )
    assert added.status_code in (200, 201), added.text
    return next(i["slug"] for i in added.json()["items"] if i["title"] == title)


async def test_versions_and_new_meta_are_admin_only(client: Any) -> None:
    user = await login(client)
    path = "/v1/admin/library/labor-code/versions"
    assert (await client.post(path, json=VERSION)).status_code == 401
    assert (await client.post(path, json=VERSION, headers=user)).status_code == 403
    body = {"legal_status": "repealed", "repealed_on": "2020-01-01"}
    r = await client.put("/v1/admin/library/labor-code/meta", json=body, headers=user)
    assert r.status_code == 403


async def test_meta_dates_are_validated_and_stored_with_provenance(client: Any) -> None:
    admin = await admin_headers(client)
    slug = await _new_law(client, admin, "Закон о датах")
    url = f"/v1/admin/library/{slug}/meta"
    bad = [
        ({"adopted_on": "2016-01-01", "published_on": "2015-12-31"}, "published_before_adopted"),
        ({"adopted_on": "2016-01-01", "effective_on": "2015-01-01"}, "effective_before_adopted"),
        (
            {"effective_on": "2016-01-01", "repealed_on": "2015-01-01", "legal_status": "repealed"},
            "repealed_before_effective",
        ),
        (
            {"repealed_on": "2020-01-01", "legal_status": "in_force"},
            "repealed_on_needs_status_repealed",
        ),
        ({"meta_source_url": "https://example.com/law"}, "not_an_adilet_url"),
        ({"meta_provenance": "x" * 501}, "string_too_long"),
    ]
    for body, code in bad:
        r = await client.put(url, json=body, headers=admin)
        assert r.status_code == 422, (body, r.text)
        assert code in r.text, (code, r.text)
    good = {
        "adopted_on": "2015-11-23",
        "published_on": "2015-11-25",
        "effective_on": "2016-01-01",
        "legal_status": "repealed",
        "repealed_on": "2024-01-01",
        "meta_source_url": ADILET,
        "meta_provenance": "adilet.zan.kz, карточка документа",
    }
    r = await client.put(url, json=good, headers=admin)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["published_on"] == "2015-11-25" and out["repealed_on"] == "2024-01-01"
    assert out["meta_provenance"] == "adilet.zan.kz, карточка документа"
    # unknown stays unknown: a later save without the date clears it, nothing is guessed
    r = await client.put(url, json={"legal_status": "in_force"}, headers=admin)
    assert r.json()["published_on"] is None and r.json()["repealed_on"] is None
    audit = (await client.get("/v1/admin/audit", headers=admin)).json()["items"]
    mine = [e for e in audit if e["target"] == slug and e["action"] == "law_meta.update"]
    assert any((e["after"] or {}).get("published_on") == "2015-11-25" for e in mine)
    assert any((e["before"] or {}).get("repealed_on") == "2024-01-01" for e in mine)


async def test_versions_say_current_text_only_until_a_verified_one_is_added(client: Any) -> None:
    admin = await admin_headers(client)
    slug = await _new_law(client, admin, "Закон о редакциях")
    r = await client.get(f"/v1/library/{slug}/versions")
    assert r.status_code == 200, r.text
    assert r.json() == {"items": [], "current_text_only": True}
    url = f"/v1/admin/library/{slug}/versions"
    r = await client.post(
        url, json={**VERSION, "source_url": "https://example.com/x"}, headers=admin
    )
    assert r.status_code == 422 and "not_an_adilet_url" in r.text
    r = await client.post(url, json={**VERSION, "effective_to": "2015-01-01"}, headers=admin)
    assert r.status_code == 422 and "version_range_reversed" in r.text
    r = await client.post(url, json=VERSION, headers=admin)
    assert r.status_code == 201, r.text
    overlap = {**VERSION, "effective_from": "2019-06-01", "effective_to": None}
    assert (await client.post(url, json=overlap, headers=admin)).status_code == 409
    # another article may share the dates
    other = {**VERSION, "article_path": "Статья 3"}
    assert (await client.post(url, json=other, headers=admin)).status_code == 201
    listed = (await client.get(f"/v1/library/{slug}/versions")).json()
    assert listed["current_text_only"] is False and len(listed["items"]) == 2
    assert listed["items"][0]["provenance"] == VERSION["provenance"]
    audit = (await client.get("/v1/admin/audit", headers=admin)).json()["items"]
    assert sum(e["action"] == "law_version.add" and e["target"] == slug for e in audit) == 2
    assert (await client.get("/v1/library/no-such-law/versions")).status_code == 404
