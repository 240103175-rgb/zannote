"""App-wide search for the command palette (#275)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from app.api.deps import SessionDep, UserDep
from app.core.ratelimit import enforce
from app.services import search as svc

router = APIRouter(tags=["search"])


class SearchHitOut(BaseModel):
    kind: svc.Kind
    id: uuid.UUID
    notebook_id: uuid.UUID
    notebook_title: str
    title: str
    created_at: datetime
    # a question's answer, so the notebook can scroll to it
    answer_id: uuid.UUID | None = None


class SearchOut(BaseModel):
    items: list[SearchHitOut]


@router.get("/v1/search", response_model=SearchOut, operation_id="searchEverything")
async def search_everything(
    request: Request,
    user: UserDep,
    session: SessionDep,
    q: Annotated[str, Query(min_length=2, max_length=200)],
) -> SearchOut:
    """Notebooks, documents, questions and reviews the user can open; laws: /v1/library/search."""
    await enforce(request.app.state.redis, f"search:{user.id}", 120)
    hits = await svc.search(session, user.id, q.strip())
    return SearchOut(items=[SearchHitOut(**h.__dict__) for h in hits])
