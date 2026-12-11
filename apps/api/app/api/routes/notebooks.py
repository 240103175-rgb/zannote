from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import SessionDep, SettingsDep, UserDep, require_role
from app.models import Notebook, NotebookMember, Role, ShareLink, Source
from app.schemas import NotebookIn, NotebookList, NotebookOut, ShareLinkIn, ShareLinkOut
from app.services.quota import check_notebook_quota

router = APIRouter(prefix="/v1", tags=["notebooks"])


async def _out(session: SessionDep, nb: Notebook, role: Role) -> NotebookOut:
    count = await session.scalar(
        select(func.count()).select_from(Source).where(Source.notebook_id == nb.id)
    )
    return NotebookOut(
        id=nb.id, title=nb.title, role=role, source_count=int(count or 0), created_at=nb.created_at
    )


@router.get("/notebooks", response_model=NotebookList, operation_id="listNotebooks")
async def list_notebooks(user: UserDep, session: SessionDep) -> NotebookList:
    counts = (
        select(Source.notebook_id, func.count().label("n")).group_by(Source.notebook_id).subquery()
    )
    rows = await session.execute(
        select(Notebook, NotebookMember.role, func.coalesce(counts.c.n, 0))
        .join(NotebookMember, NotebookMember.notebook_id == Notebook.id)
        .outerjoin(counts, counts.c.notebook_id == Notebook.id)
        .where(NotebookMember.user_id == user.id, Notebook.deleted_at.is_(None))
        .order_by(Notebook.created_at.desc())
    )  # single query with aggregated counts (no N+1)
    return NotebookList(
        items=[
            NotebookOut(
                id=nb.id, title=nb.title, role=role, source_count=n, created_at=nb.created_at
            )
            for nb, role, n in rows
        ]
    )


@router.post(
    "/notebooks", response_model=NotebookOut, status_code=201, operation_id="createNotebook"
)
async def create_notebook(body: NotebookIn, user: UserDep, session: SessionDep) -> NotebookOut:
    await check_notebook_quota(session, user.id)
    nb = Notebook(owner_id=user.id, title=body.title)
    session.add(nb)
    await session.flush()
    session.add(NotebookMember(notebook_id=nb.id, user_id=user.id, role=Role.owner))
    await session.commit()
    return await _out(session, nb, Role.owner)


@router.get("/notebooks/{notebook_id}", response_model=NotebookOut, operation_id="getNotebook")
async def get_notebook(notebook_id: uuid.UUID, user: UserDep, session: SessionDep) -> NotebookOut:
    role = await require_role(session, notebook_id, user, Role.viewer)
    nb = await session.get(Notebook, notebook_id)
    assert nb is not None
    return await _out(session, nb, role)


@router.patch("/notebooks/{notebook_id}", response_model=NotebookOut, operation_id="renameNotebook")
async def rename_notebook(
    notebook_id: uuid.UUID, body: NotebookIn, user: UserDep, session: SessionDep
) -> NotebookOut:
    role = await require_role(session, notebook_id, user, Role.editor)
    nb = await session.get(Notebook, notebook_id)
    assert nb is not None
    nb.title = body.title
    await session.commit()
    return await _out(session, nb, role)


@router.delete("/notebooks/{notebook_id}", status_code=204, operation_id="deleteNotebook")
async def delete_notebook(notebook_id: uuid.UUID, user: UserDep, session: SessionDep) -> Response:
    await require_role(session, notebook_id, user, Role.owner)
    nb = await session.get(Notebook, notebook_id)
    assert nb is not None
    nb.deleted_at = datetime.now(UTC)
    await session.commit()
    return Response(status_code=204)


@router.post(
    "/notebooks/{notebook_id}/share-links",
    response_model=ShareLinkOut,
    status_code=201,
    operation_id="createShareLink",
)
async def create_share_link(
    notebook_id: uuid.UUID,
    body: ShareLinkIn,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
) -> ShareLinkOut:
    await require_role(session, notebook_id, user, Role.owner)
    link = ShareLink(notebook_id=notebook_id, token=secrets.token_urlsafe(32), role=body.role)
    session.add(link)
    await session.commit()
    return ShareLinkOut(
        token=link.token, role=link.role, url=f"{settings.public_web_url}/join/{link.token}"
    )


@router.post(
    "/share-links/{token}/accept", response_model=NotebookOut, operation_id="acceptShareLink"
)
async def accept_share_link(token: str, user: UserDep, session: SessionDep) -> NotebookOut:
    link = await session.scalar(
        select(ShareLink).where(ShareLink.token == token, ShareLink.revoked_at.is_(None))
    )
    if link is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "share_link_not_found")
    await session.execute(
        insert(NotebookMember)
        .values(notebook_id=link.notebook_id, user_id=user.id, role=link.role)
        .on_conflict_do_nothing()  # never downgrade/upgrade an existing member
    )
    await session.commit()
    return await get_notebook(link.notebook_id, user, session)
