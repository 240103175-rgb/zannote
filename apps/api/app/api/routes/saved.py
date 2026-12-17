"""Saved law articles (#294)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import SessionDep, UserDep
from app.core.ratelimit import enforce
from app.services import saved as svc

router = APIRouter(prefix="/v1", tags=["saved"])


class SavedArticleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    law_slug: str
    law_title: str
    path: str
    ord: int
    excerpt: str
    note: str | None
    created_at: datetime
    updated_at: datetime | None


class SavedArticleList(BaseModel):
    items: list[SavedArticleOut]


class SaveArticleIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    slug: str = Field(min_length=1, max_length=60)
    ord: int = Field(ge=0)
    note: str | None = Field(default=None, max_length=2000)


class SavedNoteIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    note: str = Field(max_length=2000)


def _missing() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "saved_not_found")


@router.get("/saved-articles", response_model=SavedArticleList, operation_id="listSavedArticles")
async def list_saved(
    user: UserDep, session: SessionDep, slug: Annotated[str | None, Query(max_length=60)] = None
) -> SavedArticleList:
    """The user's saved articles, newest first; `slug` narrows to one law."""
    rows = await svc.list_saved(session, user.id, slug)
    return SavedArticleList(items=[SavedArticleOut.model_validate(r) for r in rows])


@router.post(
    "/saved-articles",
    response_model=SavedArticleOut,
    status_code=201,
    operation_id="saveArticle",
    responses={404: {"description": "article_not_found"}, 409: {"description": "saved_limit"}},
)
async def save_article(
    body: SaveArticleIn, request: Request, user: UserDep, session: SessionDep
) -> SavedArticleOut:
    """Keep a library article. Saving the same article again returns the saved one."""
    await enforce(request.app.state.redis, f"saved:{user.id}", 120)
    try:
        row = await svc.save(session, user.id, body.slug, body.ord, body.note)
    except svc.ArticleNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "article_not_found") from None
    except svc.SavedLimitError:
        raise HTTPException(status.HTTP_409_CONFLICT, "saved_limit") from None
    return SavedArticleOut.model_validate(row)


@router.patch(
    "/saved-articles/{saved_id}", response_model=SavedArticleOut, operation_id="updateSavedArticle"
)
async def update_saved(
    saved_id: uuid.UUID, body: SavedNoteIn, user: UserDep, session: SessionDep
) -> SavedArticleOut:
    """Change the note; an empty note removes it."""
    try:
        return SavedArticleOut.model_validate(
            await svc.set_note(session, user.id, saved_id, body.note)
        )
    except svc.SavedNotFoundError:
        raise _missing() from None


@router.delete("/saved-articles/{saved_id}", status_code=204, operation_id="deleteSavedArticle")
async def delete_saved(saved_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    try:
        await svc.remove(session, user.id, saved_id)
    except svc.SavedNotFoundError:
        raise _missing() from None
    return Response(status_code=204)
