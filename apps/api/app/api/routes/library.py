from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError

from app.api.deps import SessionDep, UserDep, require_role
from app.core.config import get_settings
from app.core.ratelimit import enforce
from app.models import Role
from app.schemas import SourceOut
from app.services import library

router = APIRouter(tags=["library"])


class LibraryLawOut(BaseModel):
    slug: str
    title: str
    summary: str
    url: str
    ready: bool
    chunk_count: int


class LibraryList(BaseModel):
    items: list[LibraryLawOut]


class LibraryAddIn(BaseModel):
    slug: str


@router.get("/v1/library", response_model=LibraryList, operation_id="listLibrary")
async def list_library(session: SessionDep) -> LibraryList:
    """Public catalogue of built-in laws; `ready` laws are added to a notebook instantly."""
    entries = await library.list_library(session, library.seed_slugs(get_settings().library_seed))
    return LibraryList(
        items=[
            LibraryLawOut(
                slug=e.law.slug,
                title=e.law.title,
                summary=e.law.summary,
                url=e.law.url,
                ready=e.ready,
                chunk_count=e.chunk_count,
            )
            for e in entries
        ]
    )


class LawArticleOut(BaseModel):
    ord: int
    path: str
    text: str


class LawTextOut(BaseModel):
    slug: str
    title: str
    summary: str
    url: str
    loaded_at: datetime | None
    articles: list[LawArticleOut]


class LibraryHitOut(BaseModel):
    slug: str
    law_title: str
    ord: int
    path: str
    # matched words are wrapped in «‹ and ›»; the client renders them as highlights
    snippet: str


class LibrarySearchOut(BaseModel):
    items: list[LibraryHitOut]


@router.get("/v1/library/search", response_model=LibrarySearchOut, operation_id="searchLibrary")
async def search_library(
    request: Request,
    session: SessionDep,
    q: str = Query(min_length=1, max_length=200),
    slug: str | None = Query(default=None, max_length=60),
) -> LibrarySearchOut:
    """Search the built-in laws by article number or words; public, no AI involved (#270)."""
    ip = request.client.host if request.client else "-"
    await enforce(request.app.state.redis, f"libsearch:{ip}", 120)
    hits = await library.search_library(session, q.strip(), slug)
    return LibrarySearchOut(
        items=[
            LibraryHitOut(
                slug=h.law.slug, law_title=h.law.title, ord=h.ord, path=h.path, snippet=h.snippet
            )
            for h in hits
        ]
    )


@router.get("/v1/library/{slug}/text", response_model=LawTextOut, operation_id="getLibraryLaw")
async def get_library_law(slug: str, session: SessionDep) -> LawTextOut:
    """The full text of a built-in law, article by article, from our own DB (#270)."""
    lt = await library.law_text(session, slug)
    if lt is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    return LawTextOut(
        slug=lt.law.slug,
        title=lt.law.title,
        summary=lt.law.summary,
        url=lt.law.url,
        loaded_at=lt.source.created_at,
        articles=[LawArticleOut(ord=c.ord, path=c.path, text=c.text) for c in lt.articles],
    )


@router.post(
    "/v1/notebooks/{notebook_id}/sources/library",
    response_model=SourceOut,
    status_code=201,
    operation_id="addLibrarySource",
)
async def add_library_source(
    notebook_id: uuid.UUID, body: LibraryAddIn, user: UserDep, session: SessionDep
) -> SourceOut:
    await require_role(session, notebook_id, user, Role.editor)
    law = await library.find_law(session, body.slug)
    if law is None or law.hidden:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    try:
        src = await library.add_to_notebook(session, notebook_id, body.slug)
    except library.LibraryNotReadyError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, "law_not_ready") from exc
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "source_already_in_notebook") from exc
    return SourceOut.model_validate(src)
