"""#307: a question that Gemini fails to answer during a short overload is asked again, and a
question the model never answered does not take a unit from the monthly limit."""

from __future__ import annotations

from typing import Any

from app.core.resilience import RetryableError
from tests.integration.test_api_flow import login, notebook_with_code


async def _questions_used(client: Any, h: dict[str, str]) -> int:
    return int((await client.get("/v1/billing/usage", headers=h)).json()["questions_used"])


async def test_question_is_asked_again_after_a_short_overload(
    client: Any, monkeypatch: Any
) -> None:
    from app.integrations.gemini import FakeLLM

    real = FakeLLM.answer
    calls = {"n": 0}

    async def flaky(self: Any, *args: Any, **kwargs: Any) -> Any:
        calls["n"] += 1
        if calls["n"] == 1:
            raise RetryableError("gemini 503: model overloaded")
        return await real(self, *args, **kwargs)

    monkeypatch.setattr(FakeLLM, "answer", flaky)
    h = await login(client)
    nb = await notebook_with_code(client, h)
    r = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Какой испытательный срок можно установить работнику по трудовому договору?"},
        headers=h,
    )
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "ok", r.json()
    assert calls["n"] == 2
    assert await _questions_used(client, h) == 1


async def test_unanswered_question_is_given_back_to_the_limit(
    client: Any, monkeypatch: Any
) -> None:
    from app.integrations.gemini import FakeLLM

    calls = {"n": 0}

    async def down(*_: Any, **__: Any) -> Any:
        calls["n"] += 1
        raise RetryableError("gemini 503: model overloaded")

    monkeypatch.setattr(FakeLLM, "answer", down)
    h = await login(client)
    nb = await notebook_with_code(client, h)
    r = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Можно ли уволить работника в период временной нетрудоспособности?"},
        headers=h,
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "llm_unavailable"
    assert body["quota_refunded"] is True
    assert calls["n"] == 2  # asked again once, then gave up
    assert await _questions_used(client, h) == 0
