"""#367: the answer history is read page by page, newest first, with nothing repeated or skipped."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from tests.integration.test_api_flow import login, notebook_with_code


async def _seed_answers(nb: str, user_id: str, n: int) -> list[str]:
    """`n` answers; pairs share a timestamp, so the cursor must break ties by id."""
    from app.db import get_sessionmaker
    from app.models import Answer, AnswerStatus, Question

    base = datetime(2026, 12, 1, tzinfo=UTC)
    async with get_sessionmaker()() as s:
        for i in range(n):
            when = base + timedelta(minutes=i // 2)
            q = Question(
                notebook_id=uuid.UUID(nb), user_id=uuid.UUID(user_id), text=f"Вопрос {i}", lang="ru"
            )
            s.add(q)
            await s.flush()
            s.add(
                Answer(
                    question_id=q.id,
                    status=AnswerStatus.insufficient_context,
                    sentences=[],
                    model="fake",
                    prompt_tokens=0,
                    completion_tokens=0,
                    latency_ms=1,
                    created_at=when,
                )
            )
        await s.commit()
    return [f"Вопрос {i}" for i in range(n)]


async def test_answers_come_page_by_page_without_repeats_or_gaps(client: Any) -> None:
    h = await login(client)
    me = (await client.get("/v1/me", headers=h)).json()["id"]
    nb = await notebook_with_code(client, h)
    asked = await _seed_answers(nb, me, 25)

    seen: list[str] = []
    before: str | None = None
    pages = 0
    while True:
        query: dict[str, Any] = {"limit": 10}
        if before:
            query["before"] = before
        r = await client.get(f"/v1/notebooks/{nb}/answers", params=query, headers=h)
        assert r.status_code == 200, r.text
        body = r.json()
        pages += 1
        seen += [a["question"] for a in body["items"]]
        if not body["has_more"]:
            break
        before = body["items"][-1]["id"]

    assert pages == 3
    assert len(seen) == len(set(seen)) == 25, "no answer repeated or skipped"
    assert set(seen) == set(asked)
    minutes = [int(q.split()[1]) // 2 for q in seen]  # the seed's timestamp of each answer
    assert minutes == sorted(minutes, reverse=True), "newest first"


async def test_answers_cursor_from_another_notebook_is_rejected(client: Any) -> None:
    h = await login(client)
    me = (await client.get("/v1/me", headers=h)).json()["id"]
    nb = await notebook_with_code(client, h)
    other = await notebook_with_code(client, h)
    await _seed_answers(other, me, 1)
    foreign = (await client.get(f"/v1/notebooks/{other}/answers", headers=h)).json()["items"][0]
    r = await client.get(f"/v1/notebooks/{nb}/answers", params={"before": foreign["id"]}, headers=h)
    assert r.status_code == 404
