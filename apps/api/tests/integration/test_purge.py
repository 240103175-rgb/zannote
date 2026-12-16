"""#339: deleted notebooks and accounts are erased for real, not only hidden."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select, update

from tests.integration.test_api_flow import login, notebook_with_code


async def _count(model: Any, *where: Any) -> int:
    from app.db import get_sessionmaker

    async with get_sessionmaker()() as s:
        return int(await s.scalar(select(func.count()).select_from(model).where(*where)) or 0)


async def _age_trash(nb: str, days: int) -> None:
    """Pretend the notebook went to the trash `days` ago."""
    from app.db import get_sessionmaker
    from app.models import Notebook

    async with get_sessionmaker()() as s:
        when = datetime.now(UTC) - timedelta(days=days)
        await s.execute(
            update(Notebook).where(Notebook.id == uuid.UUID(nb)).values(deleted_at=when)
        )
        await s.commit()


async def _purge() -> int:
    from app.db import get_sessionmaker
    from app.services.retention import purge_deleted_notebooks

    async with get_sessionmaker()() as s:
        return await purge_deleted_notebooks(s)


async def _ask(client: Any, h: dict[str, str], nb: str) -> None:
    r = await client.post(
        f"/v1/notebooks/{nb}/questions",
        json={"text": "Какой срок предупреждения при расторжении трудового договора?"},
        headers=h,
    )
    assert r.status_code == 201, r.text


async def test_notebook_past_the_trash_window_is_erased_with_everything_in_it(client: Any) -> None:
    from app.models import Answer, Chunk, Notebook, Question, Source
    from app.services.library import LIBRARY_NOTEBOOK_ID

    h = await login(client)
    old = await notebook_with_code(client, h)
    await _ask(client, h, old)
    recent = await notebook_with_code(client, h)
    kept = await notebook_with_code(client, h)
    for nb in (old, recent):
        assert (await client.delete(f"/v1/notebooks/{nb}", headers=h)).status_code == 204
    await _age_trash(old, 31)
    await _age_trash(recent, 29)
    library_before = await _count(Chunk, Chunk.notebook_id == LIBRARY_NOTEBOOK_ID)
    old_questions = select(Question.id).where(Question.notebook_id == uuid.UUID(old))
    assert await _count(Answer, Answer.question_id.in_(old_questions)) == 1

    assert await _purge() >= 1

    old_id = uuid.UUID(old)
    assert await _count(Notebook, Notebook.id == old_id) == 0
    assert await _count(Source, Source.notebook_id == old_id) == 0
    assert await _count(Chunk, Chunk.notebook_id == old_id) == 0
    assert await _count(Question, Question.notebook_id == old_id) == 0
    assert await _count(Answer) == await _count(Answer, Answer.question_id.in_(select(Question.id)))
    # still inside the 30 days: in the trash and restorable; a live notebook is untouched
    assert (await client.post(f"/v1/notebooks/{recent}/restore", headers=h)).status_code == 200
    assert (await client.get(f"/v1/notebooks/{kept}", headers=h)).status_code == 200
    assert await _count(Chunk, Chunk.notebook_id == LIBRARY_NOTEBOOK_ID) == library_before
    assert await _purge() == 0  # idempotent: nothing left to erase


async def test_deleted_account_leaves_nothing_personal_behind(client: Any) -> None:
    from app.db import get_sessionmaker
    from app.models import Notebook, NotebookMember, SavedArticle

    email = f"gone{uuid.uuid4().hex[:8]}@test.kz"
    h = await login(client, email)
    me = (await client.get("/v1/me", headers=h)).json()["id"]
    mine = await notebook_with_code(client, h)

    owner = await login(client)
    shared = (await client.post("/v1/notebooks", json={"title": "общий"}, headers=owner)).json()
    link = (
        await client.post(
            f"/v1/notebooks/{shared['id']}/share-links", json={"role": "viewer"}, headers=owner
        )
    ).json()
    assert (
        await client.post(f"/v1/share-links/{link['token']}/accept", headers=h)
    ).status_code == 200
    async with get_sessionmaker()() as s:
        s.add(
            SavedArticle(
                user_id=uuid.UUID(me),
                law_slug="labor-code",
                law_title="Трудовой кодекс",
                path="Статья 1",
                ord=1,
                excerpt="…",
                note="личная заметка",
            )
        )
        await s.commit()

    r = await client.post("/v1/me/delete", json={"confirm_email": email}, headers=h)
    assert r.status_code == 204, r.text

    uid = uuid.UUID(me)
    assert await _count(SavedArticle, SavedArticle.user_id == uid) == 0
    assert await _count(NotebookMember, NotebookMember.user_id == uid) == 0
    # nobody can restore a deleted account's notebooks, so they go on the next run
    await _purge()
    assert await _count(Notebook, Notebook.id == uuid.UUID(mine)) == 0
    assert (await client.get(f"/v1/notebooks/{shared['id']}", headers=owner)).status_code == 200
