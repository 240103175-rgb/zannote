"""#371: adding documents is rate-limited per user, so one account cannot flood the worker."""

from __future__ import annotations

from typing import Any

from tests.integration.test_api_flow import login


async def _add_text(client: Any, h: dict[str, str], nb: str, i: int) -> Any:
    return await client.post(
        f"/v1/notebooks/{nb}/sources/text",
        json={"title": f"Документ {i}", "text": f"Статья {i}. Текст документа номер {i}."},
        headers=h,
    )


async def test_adding_documents_is_limited_per_user(client: Any, monkeypatch: Any) -> None:
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "source_limit_per_minute", 3)
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "лимит"}, headers=h)).json()["id"]
    for i in range(3):
        assert (await _add_text(client, h, nb, i)).status_code == 202
    over = await _add_text(client, h, nb, 3)
    assert over.status_code == 429, over.text
    assert over.json()["detail"] == "rate_limited"
    assert over.headers["Retry-After"] == "60"
    # a retry is an upload too
    src = (await client.get(f"/v1/notebooks/{nb}/sources", headers=h)).json()["items"][0]
    retry = await client.post(f"/v1/notebooks/{nb}/sources/{src['id']}/retry", headers=h)
    assert retry.status_code == 429

    # another user is not affected
    other = await login(client)
    nb2 = (await client.post("/v1/notebooks", json={"title": "другой"}, headers=other)).json()["id"]
    assert (await _add_text(client, other, nb2, 0)).status_code == 202


async def test_hourly_limit_applies_too(client: Any, monkeypatch: Any) -> None:
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "source_limit_per_hour", 2)
    h = await login(client)
    nb = (await client.post("/v1/notebooks", json={"title": "час"}, headers=h)).json()["id"]
    assert (await _add_text(client, h, nb, 0)).status_code == 202
    assert (await _add_text(client, h, nb, 1)).status_code == 202
    over = await _add_text(client, h, nb, 2)
    assert over.status_code == 429
    assert over.headers["Retry-After"] == "3600"
