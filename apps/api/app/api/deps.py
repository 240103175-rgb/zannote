from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.security import read_admin_claims, read_session_claims
from app.core.telemetry import current_user_id
from app.db import get_session
from app.models import AppUser, Notebook, NotebookMember, Role

SessionDep = Annotated[AsyncSession, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings)]

ROLE_RANK = {Role.viewer: 0, Role.editor: 1, Role.owner: 2}


def _token(request: Request, authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:]
    return request.cookies.get("zn_session")


async def current_user(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    authorization: Annotated[str | None, Header()] = None,
) -> AppUser:
    token = _token(request, authorization)
    claims = read_session_claims(settings, token) if token else None
    user = await session.get(AppUser, claims.user_id) if claims else None
    # deleted accounts and tokens issued before "sign out everywhere"/password change are dead
    if (
        user is None
        or claims is None
        or user.deleted_at is not None
        or claims.version != user.token_version
    ):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "not_authenticated")
    current_user_id.set(str(user.id))
    return user


UserDep = Annotated[AppUser, Depends(current_user)]


ADMIN_COOKIE = "zn_admin"


async def admin_user(user: UserDep, settings: SettingsDep, request: Request) -> AppUser:
    """Admin area guard: accounts listed in ZN_ADMINS (#265) that also passed the separate
    admin login (#319). A user session alone is not enough to change the site."""
    from app.services.admin import is_admin

    if not is_admin(settings, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "admin_only")
    token = request.cookies.get(ADMIN_COOKIE) or request.headers.get("x-admin-token")
    claims = read_admin_claims(settings, token) if token else None
    if claims is None or claims.user_id != user.id or claims.version != user.token_version:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "admin_reauth_required")
    return user


AdminDep = Annotated[AppUser, Depends(admin_user)]


async def notebook_role(
    session: AsyncSession, notebook_id: uuid.UUID, user_id: uuid.UUID
) -> Role | None:
    row = await session.execute(
        select(NotebookMember.role)
        .join(Notebook, Notebook.id == NotebookMember.notebook_id)
        .where(
            NotebookMember.notebook_id == notebook_id,
            NotebookMember.user_id == user_id,
            Notebook.deleted_at.is_(None),
        )
    )
    return row.scalar_one_or_none()


async def require_role(
    session: AsyncSession, notebook_id: uuid.UUID, user: AppUser, minimum: Role
) -> Role:
    """404 (not 403) for non-members so notebook ids can't be enumerated (IDOR guard)."""
    role = await notebook_role(session, notebook_id, user.id)
    if role is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "notebook_not_found")
    if ROLE_RANK[role] < ROLE_RANK[minimum]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "insufficient_role")
    return role
