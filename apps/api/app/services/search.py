"""App-wide search over what the user can open (#275): notebooks, documents, questions, reviews.

Only notebooks the user is a member of, never a deleted one, never the system library notebook.
Plain substring match (ILIKE) on titles and question text: the data per user is small, and the
user types the words they remember. Laws are searched by `library.search_library`.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Answer, ContractReview, Notebook, NotebookMember, Question, Source
from app.services.library import LIBRARY_NOTEBOOK_ID

Kind = Literal["notebook", "source", "question", "review"]
PER_KIND = 5


@dataclass(frozen=True)
class Hit:
    kind: Kind
    id: uuid.UUID
    notebook_id: uuid.UUID
    notebook_title: str
    title: str
    created_at: datetime
    answer_id: uuid.UUID | None = None


def _pattern(q: str) -> str:
    """`q` as a literal ILIKE pattern: % and _ typed by the user match themselves."""
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _mine[*Ts](stmt: Select[*Ts], user_id: uuid.UUID) -> Select[*Ts]:
    """Restrict a query that joins Notebook to the user's live notebooks."""
    return (
        stmt.join(NotebookMember, NotebookMember.notebook_id == Notebook.id)
        .where(NotebookMember.user_id == user_id)
        .where(Notebook.deleted_at.is_(None), Notebook.id != LIBRARY_NOTEBOOK_ID)
        .limit(PER_KIND)
    )


async def search(session: AsyncSession, user_id: uuid.UUID, q: str) -> list[Hit]:
    like = _pattern(q)
    out: list[Hit] = []
    notebooks = await session.execute(
        _mine(select(Notebook).where(Notebook.title.ilike(like, escape="\\")), user_id).order_by(
            Notebook.created_at.desc()
        )
    )
    out += [Hit("notebook", n.id, n.id, n.title, n.title, n.created_at) for (n,) in notebooks]
    sources = await session.execute(
        _mine(
            select(Source, Notebook.title)
            .join(Notebook, Notebook.id == Source.notebook_id)
            .where(Source.title.ilike(like, escape="\\")),
            user_id,
        ).order_by(Source.created_at.desc())
    )
    out += [Hit("source", s.id, s.notebook_id, t, s.title, s.created_at) for s, t in sources]
    questions = await session.execute(
        _mine(
            select(Question, Notebook.title, Answer.id)
            .join(Notebook, Notebook.id == Question.notebook_id)
            .outerjoin(Answer, Answer.question_id == Question.id)
            .where(Question.text.ilike(like, escape="\\")),
            user_id,
        ).order_by(Question.created_at.desc())
    )
    out += [
        Hit("question", x.id, x.notebook_id, t, x.text, x.created_at, answer_id=a)
        for x, t, a in questions
    ]
    reviews = await session.execute(
        _mine(
            select(ContractReview, Notebook.title, Source.title)
            .join(Notebook, Notebook.id == ContractReview.notebook_id)
            .join(Source, Source.id == ContractReview.source_id)
            .where(Source.title.ilike(like, escape="\\")),
            user_id,
        ).order_by(ContractReview.created_at.desc())
    )
    out += [
        Hit("review", r.id, r.notebook_id, t, f"Проверка: {st}", r.created_at)
        for r, t, st in reviews
    ]
    return out
