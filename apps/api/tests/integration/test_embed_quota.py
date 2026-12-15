"""#238: an exhausted embedding quota degrades search; it does not take uploads or Q&A down."""

from __future__ import annotations

from typing import Any

import pytest

from app.core.resilience import RetryableError
from app.integrations.gemini import FakeLLM
from tests.integration.test_api_flow import login, notebook_with_code

pytestmark = pytest.mark.integration


async def _quota_out(self: Any, texts: list[str]) -> list[list[float]]:
    raise RetryableError("gemini 429")


async def test_upload_and_question_work_without_embeddings(client: Any, monkeypatch: Any) -> None:
    from app.core.config import get_settings
    from app.db import get_sessionmaker
    from app.integrations.gemini import get_llm
    from app.services.ingestion import backfill_embeddings

    real_embed = FakeLLM.embed
    monkeypatch.setattr(FakeLLM, "embed", _quota_out)
    h = await login(client)
    nb = await notebook_with_code(client, h)
    src = (await client.get(f"/v1/notebooks/{nb}/sources", headers=h)).json()["items"][0]
    assert src["status"] == "ready" and src["chunk_count"] >= 2, src

    r = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Можно ли расторгнуть договор в период нетрудоспособности работника?"},
        headers=h,
    )
    assert r.status_code == 201, r.text
    ans = r.json()
    assert ans["status"] == "ok", ans
    assert any("Статья 52" in c["path"] for s in ans["sentences"] for c in s["citations"])

    async with get_sessionmaker()() as session:
        assert await backfill_embeddings(session, get_llm(get_settings())) == 0  # still out
    monkeypatch.setattr(FakeLLM, "embed", real_embed)
    async with get_sessionmaker()() as session:
        filled = await backfill_embeddings(session, get_llm(get_settings()), limit=1000)
    assert filled >= src["chunk_count"]
    async with get_sessionmaker()() as session:
        assert await backfill_embeddings(session, get_llm(get_settings())) == 0
