from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError

from app.api.deps import SessionDep, UserDep, require_role
from app.core.config import get_settings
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
