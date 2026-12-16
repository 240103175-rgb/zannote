"""Saved law articles (#294): text from the library, idempotent, owner only."""

from __future__ import annotations

from typing import Any

import pytest

from tests.integration.test_api_flow import login
from tests.integration.test_library import _seed_labor

pytestmark = pytest.mark.integration


async def test_save_note_list_and_remove_an_article(client: Any, monkeypatch: Any) -> None:
    await _seed_labor(monkeypatch)
    law = (await client.get("/v1/library/labor-code/text")).json()
    art = next(a for a in law["articles"] if "Статья 52" in a["path"])
    h, other = await login(client), await login(client)
    assert (await client.get("/v1/saved-articles", headers=h)).json()["items"] == []

    r = await client.post(
        "/v1/saved-articles", json={"slug": "labor-code", "ord": art["ord"]}, headers=h
    )
    assert r.status_code == 201, r.text
    saved = r.json()
    # the server copies the law's own words; the client never sends article text
    assert saved["path"] == art["path"] and saved["law_title"] == "Трудовой кодекс РК"
    assert saved["excerpt"] and saved["excerpt"][:30] == " ".join(art["text"].split())[:30]
    again = await client.post(
        "/v1/saved-articles", json={"slug": "labor-code", "ord": art["ord"]}, headers=h
    )
    assert again.json()["id"] == saved["id"], "saving twice keeps one row"
    bad = {"slug": "labor-code", "ord": art["ord"], "text": "invented"}
    assert (await client.post("/v1/saved-articles", json=bad, headers=h)).status_code == 422
    for missing in ({"slug": "labor-code", "ord": 99999}, {"slug": "nope", "ord": 0}):
        r = await client.post("/v1/saved-articles", json=missing, headers=h)
        assert r.status_code == 404 and r.json()["detail"] == "article_not_found"

    url = f"/v1/saved-articles/{saved['id']}"
    noted = await client.patch(url, json={"note": "  Для спора с ТОО  "}, headers=h)
    assert noted.json()["note"] == "Для спора с ТОО" and noted.json()["updated_at"]
    items = (await client.get("/v1/saved-articles", headers=h)).json()["items"]
    assert [(i["id"], i["note"]) for i in items] == [(saved["id"], "Для спора с ТОО")]
    by_law = await client.get("/v1/saved-articles", params={"slug": "nope"}, headers=h)
    assert by_law.json()["items"] == []
    home = (await client.get("/v1/dashboard", headers=h)).json()
    assert home["saved_articles"] == 1 and home["saved"][0]["id"] == saved["id"]

    # someone else cannot see, change or delete it; guests are turned away
    assert (await client.get("/v1/saved-articles", headers=other)).json()["items"] == []
    assert (await client.patch(url, json={"note": "x"}, headers=other)).status_code == 404
    assert (await client.delete(url, headers=other)).status_code == 404
    assert (await client.get("/v1/saved-articles")).status_code == 401

    assert (await client.patch(url, json={"note": ""}, headers=h)).json()["note"] is None
    assert (await client.delete(url, headers=h)).status_code == 204
    assert (await client.get("/v1/saved-articles", headers=h)).json()["items"] == []
    assert (await client.delete(url, headers=h)).status_code == 404
