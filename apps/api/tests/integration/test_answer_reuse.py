"""#255: a repeated question reuses the stored answer instead of spending the Gemini quota."""

from __future__ import annotations

from typing import Any

import pytest

from app.integrations.gemini import FakeLLM
from tests.integration.test_api_flow import login, notebook_with_code

pytestmark = pytest.mark.integration

Q = "Можно ли расторгнуть договор в период нетрудоспособности работника?"


async def _no_model(*_: Any, **__: Any) -> Any:
    raise AssertionError("the model must not be called for a repeated question")


async def _ask(client: Any, nb: str, h: dict[str, str], text: str = Q) -> dict[str, Any]:
    r = await client.post(f"/v1/notebooks/{nb}/questions", json={"text": text}, headers=h)
    assert r.status_code == 201, r.text
    body: dict[str, Any] = r.json()
    return body


async def test_repeated_question_reuses_the_answer(client: Any, monkeypatch: Any) -> None:
    h = await login(client)
    nb = await notebook_with_code(client, h)
    first = await _ask(client, nb, h)
    assert first["status"] == "ok"

    monkeypatch.setattr(FakeLLM, "answer", _no_model)
    monkeypatch.setattr(FakeLLM, "embed", _no_model)
    again = await _ask(
        client, nb, h, "  можно ли расторгнуть договор в период нетрудоспособности работника "
    )
    assert again["status"] == "ok"
    assert again["id"] != first["id"]
    cites = [c["chunk_id"] for s in again["sentences"] for c in s["citations"]]
    assert cites == [c["chunk_id"] for s in first["sentences"] for c in s["citations"]]


async def test_a_new_document_invalidates_the_stored_answer(client: Any, monkeypatch: Any) -> None:
    h = await login(client)
    nb = await notebook_with_code(client, h)
    assert (await _ask(client, nb, h))["status"] == "ok"
    r = await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": "Дополнение", "text": "Статья 1. Работодатель обязан соблюдать закон. " * 5},
        headers=h,
    )
    assert r.status_code == 202, r.text

    calls: list[int] = []
    real = FakeLLM.answer

    async def counting(self: Any, *a: Any, **k: Any) -> Any:
        calls.append(1)
        return await real(self, *a, **k)

    monkeypatch.setattr(FakeLLM, "answer", counting)
    assert (await _ask(client, nb, h))["status"] == "ok"
    assert calls, "after a new document the answer must be generated again"


async def test_answers_are_not_reused_across_notebooks(client: Any, monkeypatch: Any) -> None:
    h = await login(client)
    nb1 = await notebook_with_code(client, h)
    assert (await _ask(client, nb1, h))["status"] == "ok"
    nb2 = await notebook_with_code(client, h)

    calls: list[int] = []
    real = FakeLLM.answer

    async def counting(self: Any, *a: Any, **k: Any) -> Any:
        calls.append(1)
        return await real(self, *a, **k)

    monkeypatch.setattr(FakeLLM, "answer", counting)
    ans = await _ask(client, nb2, h)
    assert ans["status"] == "ok" and calls
    nb2_sources = {
        s["id"]
        for s in (await client.get(f"/v1/notebooks/{nb2}/sources", headers=h)).json()["items"]
    }
    assert all(c["source_id"] in nb2_sources for s in ans["sentences"] for c in s["citations"])
