"""Built-in law library: every notebook searches it; users add only their own documents."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from sqlalchemy import delete, select

from app.core.config import get_settings
from app.db import get_sessionmaker
from app.integrations.gemini import get_llm
from app.models import Chunk, Notebook
from app.services.library import sync_library

pytestmark = pytest.mark.integration

CONTRACT = """ТРУДОВОЙ ДОГОВОР № 17
1. Испытательный срок
1.1. Работнику устанавливается испытательный срок продолжительностью 6 месяцев.
2. Рабочее время
2.1. Продолжительность рабочего времени работника составляет 48 часов в неделю.
"""


@pytest.fixture
async def library(client: Any) -> AsyncIterator[dict[str, str]]:
    settings = get_settings()
    async with get_sessionmaker()() as session:
        first = await sync_library(session, get_llm(settings), settings)
        second = await sync_library(session, get_llm(settings), settings)
    yield {"first": first["labour"], "second": second["labour"], "civil": first["civil-general"]}
    async with get_sessionmaker()() as session:  # keep other tests library-free
        await session.execute(delete(Notebook).where(Notebook.is_library.is_(True)))
        await session.commit()


async def login(client: Any) -> dict[str, str]:
    r = await client.post(
        "/v1/auth/dev-login", json={"email": f"lib{uuid.uuid4().hex[:8]}@test.kz"}
    )
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def test_sync_is_idempotent_and_offline_safe(library: dict[str, str], client: Any) -> None:
    assert library["first"] == "ready"
    assert library["second"] == "unchanged"  # same text → no re-embedding
    assert library["civil"] == "skipped"  # offline mode has no excerpt for it → not invented
    items = (await client.get("/v1/library", headers=await login(client))).json()["items"]
    assert [i["title"] for i in items] == ["Трудовой кодекс РК"]
    assert items[0]["status"] == "ready" and items[0]["offline_excerpt"] is True


async def test_review_with_only_the_contract_uses_the_library(
    library: dict[str, str], client: Any
) -> None:
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "Только договор"}, headers=h)).json()[
        "id"
    ]
    src = await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Договор № 17", "text": CONTRACT},
        headers=h,
    )
    r = await client.post(
        f"/v1/notebooks/{nb}/reviews", json={"source_id": src.json()["id"]}, headers=h
    )
    assert r.status_code == 202, r.text
    review = r.json()
    assert review["conflicts"] == 2
    cite = review["findings"][0]["explanation"][0]["citations"][0]
    assert cite["source_title"] == "Трудовой кодекс РК" and "Статья 36" in cite["path"]
    # the cited library article opens through the user's own notebook…
    chunk = await client.get(f"/v1/notebooks/{nb}/chunks/{cite['chunk_id']}", headers=h)
    assert chunk.status_code == 200 and "три месяца" in chunk.json()["text"]


async def test_question_in_an_empty_notebook_is_answered_from_the_library(
    library: dict[str, str], client: Any
) -> None:
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "Пусто"}, headers=h)).json()["id"]
    r = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Какая нормальная продолжительность рабочего времени в неделю?"},
        headers=h,
    )
    body = r.json()
    assert body["status"] == "ok", body
    assert any("Статья 68" in c["path"] for s in body["sentences"] for c in s["citations"])


async def test_other_users_chunks_stay_private(library: dict[str, str], client: Any) -> None:
    owner, stranger = await login(client), await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "Моё"}, headers=owner)).json()["id"]
    await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Договор", "text": CONTRACT},
        headers=owner,
    )
    async with get_sessionmaker()() as session:
        private = await session.scalar(
            select(Chunk.id).where(Chunk.notebook_id == uuid.UUID(nb)).limit(1)
        )
    assert private is not None
    their_nb = (
        await client.post("/v1/notebooks", json={"title": "Чужое"}, headers=stranger)
    ).json()["id"]
    # the library exception must not open a door to other users' private chunks
    r = await client.get(f"/v1/notebooks/{their_nb}/chunks/{private}", headers=stranger)
    assert r.status_code == 404
    assert (
        await client.get(f"/v1/notebooks/{nb}/chunks/{private}", headers=owner)
    ).status_code == 200
