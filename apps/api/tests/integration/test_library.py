"""Built-in law library: seeded once, then added to a notebook instantly (no adilet, no LLM)."""

from __future__ import annotations

from typing import Any

import pytest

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


async def test_library_add_requires_membership(client: Any) -> None:
    h = await login(client)
    other = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "x"}, headers=h)).json()["id"]
    r = await client.post(
        f"/v1/notebooks/{nb}/sources/library", json={"slug": "labor-code"}, headers=other
    )
    assert r.status_code == 404
