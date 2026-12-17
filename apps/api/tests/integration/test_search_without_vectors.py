"""#286: with the embedding quota out, full-text search alone must still find the right article."""

from __future__ import annotations

import uuid
from typing import Any

import pytest

from app.db import get_sessionmaker
from app.models import AppUser, Chunk, Notebook, Source, SourceKind, SourceStatus
from app.services.retrieval import hybrid_search

ARTICLES = {
    "36": "Статья 36. Условие об испытательном сроке\n"
    "1. Испытательный срок включается в трудовой стаж работника и не может превышать три месяца.",
    "54": "Статья 54. Ограничение расторжения трудового договора по инициативе работодателя\n"
    "1. Не допускается расторжение договора в период временной нетрудоспособности работника.",
    "68": "Статья 68. Нормальная продолжительность рабочего времени\n"
    "1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.",
}
# the shape that buried article 36 on prod: common words, many times, close together
NOISE = "Статья {n}. Обязанности работника\n" + (
    "Работник принимается работодателем на должность, работник исполняет должность, "
    "работник и работодатель заключают договор на срок до 6 месяцев. " * 3
)


@pytest.mark.parametrize(
    ("query", "article"),
    [
        ("Работник принимается на должность менеджера с испытательным сроком 6 месяцев.", "36"),
        ("Можно ли уволить работника, пока он на больничном?", "54"),
        ("Продолжительность рабочего времени составляет 48 часов в неделю.", "68"),
    ],
)
async def test_rare_legal_terms_beat_common_words(client: Any, query: str, article: str) -> None:
    texts = ARTICLES | {str(n): NOISE.format(n=n) for n in range(200, 240)}
    async with get_sessionmaker()() as s:
        user = AppUser(email=f"s{uuid.uuid4().hex}@test.kz", display_name="s")
        s.add(user)
        await s.flush()
        nb = Notebook(owner_id=user.id, title="s")
        s.add(nb)
        await s.flush()
        src = Source(
            notebook_id=nb.id,
            kind=SourceKind.text,
            title="Закон",
            content_sha256=uuid.uuid4().hex,
            status=SourceStatus.ready,
        )
        s.add(src)
        await s.flush()
        for k, (n, body) in enumerate(texts.items()):
            s.add(
                Chunk(
                    source_id=src.id,
                    notebook_id=nb.id,
                    ord=k,
                    path=f"Статья {n}",
                    text=body,
                    char_start=k,
                    char_end=k + 1,
                )
            )
        await s.flush()
        found = await hybrid_search(s, nb.id, query, None, candidates=60, top_k=10)
        await s.rollback()
    assert found[0].path == f"Статья {article}"
