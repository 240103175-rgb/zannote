from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import SessionDep, SettingsDep, UserDep, require_role
from app.models import AppUser, Notebook, NotebookMember, Role, ShareLink, Source
from app.schemas import (
    MemberList,
    MemberOut,
    NotebookIn,
    NotebookList,
    NotebookOut,
    ShareLinkIn,
    ShareLinkList,
    ShareLinkOut,
    TrashedNotebookOut,
    TrashList,
)
from app.services.quota import check_notebook_quota
from app.services.retention import TRASH_DAYS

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


@router.get("/notebooks/trash", response_model=TrashList, operation_id="listTrash")
async def list_trash(user: UserDep, session: SessionDep) -> TrashList:
    """Notebooks this user owns and deleted in the last 30 days, newest first (#317)."""
    since = datetime.now(UTC) - timedelta(days=TRASH_DAYS)
    rows = await session.scalars(
        select(Notebook)
        .where(
            Notebook.owner_id == user.id,
            Notebook.deleted_at.is_not(None),
            Notebook.deleted_at > since,
        )
        .order_by(Notebook.deleted_at.desc())
    )
    return TrashList(
        items=[
            TrashedNotebookOut(
                id=nb.id,
                title=nb.title,
                deleted_at=nb.deleted_at,
                restore_until=nb.deleted_at + timedelta(days=TRASH_DAYS),
            )
            for nb in rows
            if nb.deleted_at is not None
        ]
    )


async def _trashed_for_owner(
    session: AsyncSession, notebook_id: uuid.UUID, user: AppUser
) -> Notebook:
    """The ownership check for the trash: a deleted notebook of this owner, still restorable.

    Anyone else, or a notebook past the 30 days, gets the same 404 as a notebook that never existed.
    """
    nb = await session.get(Notebook, notebook_id)
    since = datetime.now(UTC) - timedelta(days=TRASH_DAYS)
    if nb is None or nb.owner_id != user.id or nb.deleted_at is None or nb.deleted_at <= since:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    return nb


@router.post(
    "/notebooks/{notebook_id}/restore", response_model=NotebookOut, operation_id="restoreNotebook"
)
async def restore_notebook(
    notebook_id: uuid.UUID, user: UserDep, session: SessionDep
) -> NotebookOut:
    """Undo a delete: only the owner, only within 30 days; counts toward the notebook limit."""
    nb = await _trashed_for_owner(session, notebook_id, user)
    await check_notebook_quota(session, user.id)
    nb.deleted_at = None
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
        token=link.token,
        role=link.role,
        url=f"{settings.public_web_url}/join/{link.token}",
        created_at=link.created_at,
    )


@router.get(
    "/notebooks/{notebook_id}/share-links",
    response_model=ShareLinkList,
    operation_id="listShareLinks",
)
async def list_share_links(
    notebook_id: uuid.UUID, user: UserDep, session: SessionDep, settings: SettingsDep
) -> ShareLinkList:
    await require_role(session, notebook_id, user, Role.owner)
    rows = await session.scalars(
        select(ShareLink)
        .where(ShareLink.notebook_id == notebook_id, ShareLink.revoked_at.is_(None))
        .order_by(ShareLink.created_at.desc())
    )
    return ShareLinkList(
        items=[
            ShareLinkOut(
                token=link.token,
                role=link.role,
                url=f"{settings.public_web_url}/join/{link.token}",
                created_at=link.created_at,
            )
            for link in rows
        ]
    )


@router.delete(
    "/notebooks/{notebook_id}/share-links/{token}",
    status_code=204,
    operation_id="revokeShareLink",
)
async def revoke_share_link(
    notebook_id: uuid.UUID, token: str, user: UserDep, session: SessionDep
) -> Response:
    await require_role(session, notebook_id, user, Role.owner)
    link = await session.scalar(
        select(ShareLink).where(ShareLink.notebook_id == notebook_id, ShareLink.token == token)
    )
    if link is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "share_link_not_found")
    link.revoked_at = datetime.now(UTC)
    await session.commit()
    return Response(status_code=204)


@router.get(
    "/notebooks/{notebook_id}/members", response_model=MemberList, operation_id="listMembers"
)
async def list_members(notebook_id: uuid.UUID, user: UserDep, session: SessionDep) -> MemberList:
    await require_role(session, notebook_id, user, Role.viewer)
    rows = await session.execute(
        select(AppUser, NotebookMember.role)
        .join(NotebookMember, NotebookMember.user_id == AppUser.id)
        .where(NotebookMember.notebook_id == notebook_id, AppUser.deleted_at.is_(None))
        .order_by(AppUser.display_name)
    )
    return MemberList(
        items=[
            MemberOut(
                user_id=u.id,
                email=u.email,
                display_name=u.display_name,
                role=role,
                is_you=u.id == user.id,
            )
            for u, role in rows
        ]
    )


@router.delete(
    "/notebooks/{notebook_id}/members/{user_id}",
    status_code=204,
    operation_id="removeMember",
)
async def remove_member(
    notebook_id: uuid.UUID, user_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    """Owner removes anyone but themself; any member may remove themself (leave)."""
    leaving = user_id == user.id
    role = await require_role(session, notebook_id, user, Role.viewer if leaving else Role.owner)
    if leaving and role == Role.owner:
        raise HTTPException(status.HTTP_409_CONFLICT, "owner_cannot_leave")
    member = await session.get(NotebookMember, (notebook_id, user_id))
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "member_not_found")
    if member.role == Role.owner:
        raise HTTPException(status.HTTP_409_CONFLICT, "owner_cannot_leave")
    await session.delete(member)
    await session.commit()
    return Response(status_code=204)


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
