"""The signed-in home (#290)."""

from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel

from app.api.deps import SessionDep, UserDep
from app.api.routes.saved import SavedArticleOut
from app.models import Verdict
from app.services import dashboard as svc

router = APIRouter(tags=["dashboard"])


class AttentionOut(BaseModel):
    finding_id: uuid.UUID
    review_id: uuid.UUID
    notebook_id: uuid.UUID
    notebook_title: str
    source_title: str
    path: str
    verdict: Verdict


class ActivityOut(BaseModel):
    kind: svc.ActivityKind
    id: uuid.UUID
    notebook_id: uuid.UUID
    notebook_title: str
    title: str
    created_at: datetime
    # a question's answer, so the notebook can scroll to it
    answer_id: uuid.UUID | None = None


class DashboardOut(BaseModel):
    notebooks: int
    sources: int
    questions: int
    reviews: int
    # undecided findings of the latest finished review of each contract
    open_conflicts: int
    open_not_covered: int
    attention: list[AttentionOut]
    activity: list[ActivityOut]
    saved_articles: int = 0
    # the three most recently saved law articles (#294)
    saved: list[SavedArticleOut] = []


@router.get("/v1/dashboard", response_model=DashboardOut, operation_id="getDashboard")
async def get_dashboard(user: UserDep, session: SessionDep) -> DashboardOut:
    """Counts, unresolved contract findings and recent activity across the user's notebooks."""
    d = await svc.dashboard(session, user.id)
    return DashboardOut(
        **{k: getattr(d, k) for k in ("notebooks", "sources", "questions", "reviews")},
        open_conflicts=d.open_conflicts,
        open_not_covered=d.open_not_covered,
        attention=[AttentionOut(**a.__dict__) for a in d.attention],
        activity=[ActivityOut(**a.__dict__) for a in d.activity],
        saved_articles=d.saved_articles,
        saved=[SavedArticleOut.model_validate(r) for r in d.saved],
    )
