"""The signed-in home (#290): counts, unresolved review findings and recent activity.

Same visibility rule as search: notebooks the user is a member of, never a deleted one, never
the system library notebook. Only the latest finished review of each contract counts, so an
older re-run never doubles the "needs attention" numbers.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

from sqlalchemy import Select, func, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Answer,
    ClauseFinding,
    ContractReview,
    Notebook,
    NotebookMember,
    Question,
    ReviewStatus,
    SavedArticle,
    Source,
    Verdict,
)
from app.services import saved
from app.services.library import LIBRARY_NOTEBOOK_ID

ATTENTION = 6
ACTIVITY = 8
SAVED = 3
ActivityKind = Literal["question", "source", "review"]


@dataclass(frozen=True)
class Attention:
    finding_id: uuid.UUID
    review_id: uuid.UUID
    notebook_id: uuid.UUID
    notebook_title: str
    source_title: str
    path: str
    verdict: Verdict


@dataclass(frozen=True)
class Activity:
    kind: ActivityKind
    id: uuid.UUID
    notebook_id: uuid.UUID
    notebook_title: str
    title: str
    created_at: datetime
    answer_id: uuid.UUID | None = None


@dataclass
class Dashboard:
    notebooks: int = 0
    sources: int = 0
    questions: int = 0
    reviews: int = 0
    open_conflicts: int = 0
    open_not_covered: int = 0
    saved_articles: int = 0
    attention: list[Attention] = field(default_factory=list)
    activity: list[Activity] = field(default_factory=list)
    saved: list[SavedArticle] = field(default_factory=list)


def _mine[*Ts](stmt: Select[*Ts], user_id: uuid.UUID) -> Select[*Ts]:
    """Restrict a query that joins Notebook to the user's live notebooks."""
    return (
        stmt.join(NotebookMember, NotebookMember.notebook_id == Notebook.id)
        .where(NotebookMember.user_id == user_id)
        .where(Notebook.deleted_at.is_(None), Notebook.id != LIBRARY_NOTEBOOK_ID)
    )


async def _count(session: AsyncSession, user_id: uuid.UUID, model: type, col: object) -> int:
    stmt = _mine(
        select(func.count()).select_from(model).join(Notebook, Notebook.id == col), user_id
    )
    return int((await session.execute(stmt)).scalar_one())


def _latest_reviews(user_id: uuid.UUID) -> Select[uuid.UUID]:
    """The id of the newest finished review of each contract the user can open."""
    return _mine(
        select(ContractReview.id)
        .join(Notebook, Notebook.id == ContractReview.notebook_id)
        .where(ContractReview.status == ReviewStatus.done)
        .ext(distinct_on(ContractReview.source_id))
        .order_by(ContractReview.source_id, ContractReview.created_at.desc()),
        user_id,
    )


async def _attention(session: AsyncSession, user_id: uuid.UUID, d: Dashboard) -> None:
    latest = _latest_reviews(user_id).subquery()
    open_ = (
        ClauseFinding.review_id.in_(select(latest.c.id)),
        ClauseFinding.decision.is_(None),
        ClauseFinding.verdict.in_([Verdict.conflict, Verdict.not_covered]),
    )
    counts = await session.execute(
        select(ClauseFinding.verdict, func.count()).where(*open_).group_by(ClauseFinding.verdict)
    )
    by_verdict = {v: int(n) for v, n in counts}
    d.open_conflicts = by_verdict.get(Verdict.conflict, 0)
    d.open_not_covered = by_verdict.get(Verdict.not_covered, 0)
    rows = await session.execute(
        select(ClauseFinding, ContractReview, Notebook.title, Source.title)
        .join(ContractReview, ContractReview.id == ClauseFinding.review_id)
        .join(Notebook, Notebook.id == ContractReview.notebook_id)
        .join(Source, Source.id == ContractReview.source_id)
        .where(*open_)
        # conflicts first, then the newest review, then the order of the clauses in the contract
        .order_by(
            (ClauseFinding.verdict != Verdict.conflict),
            ContractReview.created_at.desc(),
            ClauseFinding.ord,
        )
        .limit(ATTENTION)
    )
    d.attention = [
        Attention(f.id, r.id, r.notebook_id, nt, st, f.path, f.verdict) for f, r, nt, st in rows
    ]


async def _activity(session: AsyncSession, user_id: uuid.UUID) -> list[Activity]:
    questions = await session.execute(
        _mine(
            select(Question, Notebook.title, Answer.id)
            .join(Notebook, Notebook.id == Question.notebook_id)
            .outerjoin(Answer, Answer.question_id == Question.id),
            user_id,
        )
        .order_by(Question.created_at.desc())
        .limit(ACTIVITY)
    )
    out = [
        Activity("question", q.id, q.notebook_id, t, q.text, q.created_at, answer_id=a)
        for q, t, a in questions
    ]
    sources = await session.execute(
        _mine(
            select(Source, Notebook.title).join(Notebook, Notebook.id == Source.notebook_id),
            user_id,
        )
        .order_by(Source.created_at.desc())
        .limit(ACTIVITY)
    )
    out += [Activity("source", s.id, s.notebook_id, t, s.title, s.created_at) for s, t in sources]
    reviews = await session.execute(
        _mine(
            select(ContractReview, Notebook.title, Source.title)
            .join(Notebook, Notebook.id == ContractReview.notebook_id)
            .join(Source, Source.id == ContractReview.source_id),
            user_id,
        )
        .order_by(ContractReview.created_at.desc())
        .limit(ACTIVITY)
    )
    out += [
        Activity("review", r.id, r.notebook_id, t, f"Проверка: {st}", r.created_at)
        for r, t, st in reviews
    ]
    return sorted(out, key=lambda a: a.created_at, reverse=True)[:ACTIVITY]


async def dashboard(session: AsyncSession, user_id: uuid.UUID) -> Dashboard:
    d = Dashboard()
    nbs = _mine(select(func.count()).select_from(Notebook), user_id)
    d.notebooks = int((await session.execute(nbs)).scalar_one())
    d.sources = await _count(session, user_id, Source, Source.notebook_id)
    d.questions = await _count(session, user_id, Question, Question.notebook_id)
    d.reviews = await _count(session, user_id, ContractReview, ContractReview.notebook_id)
    await _attention(session, user_id, d)
    d.activity = await _activity(session, user_id)
    d.saved = await saved.list_saved(session, user_id, limit=SAVED)
    d.saved_articles = await saved.count_saved(session, user_id)
    return d
