"""The built-in law library: the codes every notebook already searches."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import SessionDep, SettingsDep, UserDep
from app.schemas import LibraryItem, LibraryList
from app.services.library import list_library

router = APIRouter(prefix="/v1", tags=["library"])


@router.get("/library", response_model=LibraryList, operation_id="listLibrary")
async def get_library(_: UserDep, session: SessionDep, settings: SettingsDep) -> LibraryList:
    return LibraryList(
        items=[
            LibraryItem(
                id=s.id,
                title=s.title,
                status=s.status,
                chunk_count=s.chunk_count,
                offline_excerpt=settings.llm_mode == "fake",
            )
            for s in await list_library(session)
        ]
    )
