"""Built-in law library: seeded once, then added to a notebook instantly (no adilet, no LLM)."""

from __future__ import annotations

from typing import Any

import pytest

from tests.integration.admin_auth import admin_headers
from tests.integration.test_api_flow import LABOR_CODE, login

pytestmark = pytest.mark.integration


async def test_library_seed_add_and_ask(client: Any, monkeypatch: Any) -> None:
    from app.core.config import get_settings
    from app.db import get_sessionmaker
    from app.integrations import fetcher
    from app.integrations.gemini import get_llm
    from app.services.library import seed_library

    calls: list[str] = []

    async def fake_fetch(url: str, client: Any = None) -> fetcher.Fetched:
        calls.append(url)
        return fetcher.Fetched(title="ignored", text=LABOR_CODE + "\n" + url, final_url=url)

    monkeypatch.setattr("app.services.ingestion.fetch_document", fake_fetch)
    async with get_sessionmaker()() as session:
        first = await seed_library(session, get_llm(get_settings()))
    assert set(first.values()) == {"ready"}
    async with get_sessionmaker()() as session:
        await seed_library(session, get_llm(get_settings()))
    assert len(calls) == len(first), "a second seed must not refetch ready laws"
    async with get_sessionmaker()() as session:
        only = await seed_library(session, get_llm(get_settings()), {"labor-code"})
    assert list(only) == ["labor-code"], "only the configured laws are seeded"

    lib = (await client.get("/v1/library")).json()["items"]
    labor = next(i for i in lib if i["slug"] == "labor-code")
    assert labor["ready"] and labor["chunk_count"] >= 2

    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "lib"}, headers=h)).json()["id"]
    monkeypatch.setattr("app.services.ingestion.fetch_document", None)  # adilet must not be used
    r = await client.post(
        f"/v1/notebooks/{nb}/sources/library", json={"slug": "labor-code"}, headers=h
    )
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "ready" and r.json()["title"] == "Трудовой кодекс РК"

    dup = await client.post(
        f"/v1/notebooks/{nb}/sources/library", json={"slug": "labor-code"}, headers=h
    )
    assert dup.status_code == 409
    missing = await client.post(
        f"/v1/notebooks/{nb}/sources/library", json={"slug": "nope"}, headers=h
    )
    assert missing.status_code == 404

    ans = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Можно ли расторгнуть договор в период нетрудоспособности работника?"},
        headers=h,
    )
    assert ans.status_code == 201, ans.text
    body = ans.json()
    assert body["status"] == "ok"
    assert any("Статья 52" in c["path"] for s in body["sentences"] for c in s["citations"])
    # #364: the citation opens its article with the library's provenance; the import date is
    # `synced_at`, the effective date stays empty until an admin fills it from the official source
    cite = next(c for s in body["sentences"] for c in s["citations"] if "Статья 52" in c["path"])
    r = await client.get(f"/v1/notebooks/{nb}/chunks/{cite['chunk_id']}/context", headers=h)
    assert r.status_code == 200, r.text
    law = r.json()["law"]
    assert law["slug"] == "labor-code" and law["url"].startswith("https://adilet.zan.kz/")
    assert law["meta"]["synced_at"] and law["meta"]["effective_on"] is None
    assert law["meta"]["legal_status"] == "unknown"


async def test_library_add_requires_membership(client: Any) -> None:
    h = await login(client)
    other = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "x"}, headers=h)).json()["id"]
    r = await client.post(
        f"/v1/notebooks/{nb}/sources/library", json={"slug": "labor-code"}, headers=other
    )
    assert r.status_code == 404


async def _seed_labor(monkeypatch: Any) -> None:
    from app.core.config import get_settings
    from app.db import get_sessionmaker
    from app.integrations import fetcher
    from app.integrations.gemini import get_llm
    from app.services.library import seed_library

    async def fake_fetch(url: str, client: Any = None) -> fetcher.Fetched:
        return fetcher.Fetched(title="ignored", text=LABOR_CODE + "\n" + url, final_url=url)

    monkeypatch.setattr("app.services.ingestion.fetch_document", fake_fetch)
    async with get_sessionmaker()() as session:
        await seed_library(session, get_llm(get_settings()), {"labor-code"})


async def test_read_a_law_article_by_article(client: Any, monkeypatch: Any) -> None:
    await _seed_labor(monkeypatch)
    r = await client.get("/v1/library/labor-code/text")
    assert r.status_code == 200, r.text
    law = r.json()
    assert law["title"] == "Трудовой кодекс РК" and law["url"].startswith("https://adilet")
    paths = [a["path"] for a in law["articles"]]
    assert any("Статья 52" in p for p in paths)
    # reading order follows the text, not the chunk ids
    assert law["articles"][0]["text"].lstrip().startswith(("Глава", "Статья"))
    assert (await client.get("/v1/library/nope/text")).status_code == 404


async def test_search_by_article_number_and_words(client: Any, monkeypatch: Any) -> None:
    await _seed_labor(monkeypatch)
    for q in ("52", "ст. 52", "Статья 52"):
        hits = (await client.get("/v1/library/search", params={"q": q})).json()["items"]
        assert hits and all("Статья 52" in h["path"] for h in hits), (q, hits)
    words = (
        await client.get("/v1/library/search", params={"q": "временной нетрудоспособности"})
    ).json()["items"]
    assert words and words[0]["slug"] == "labor-code"
    assert "«‹" in words[0]["snippet"], "matched words are marked for highlighting"
    scoped = (
        await client.get("/v1/library/search", params={"q": "работник", "slug": "nope"})
    ).json()["items"]
    assert scoped == []
    nothing = (await client.get("/v1/library/search", params={"q": "зззззз"})).json()["items"]
    assert nothing == []


async def test_hidden_law_cannot_be_read_or_found(client: Any, monkeypatch: Any) -> None:
    await _seed_labor(monkeypatch)
    admin = await admin_headers(client)
    hide = await client.patch("/v1/admin/library/labor-code", json={"hidden": True}, headers=admin)
    assert hide.status_code == 200
    try:
        assert (await client.get("/v1/library/labor-code/text")).status_code == 404
        hits = (await client.get("/v1/library/search", params={"q": "52"})).json()["items"]
        assert all(h["slug"] != "labor-code" for h in hits)
    finally:
        await client.patch("/v1/admin/library/labor-code", json={"hidden": False}, headers=admin)
