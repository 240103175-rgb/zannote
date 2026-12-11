from __future__ import annotations

import secrets
from typing import Annotated

from fastapi import APIRouter, Cookie, HTTPException, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select

from app.api.deps import SessionDep, SettingsDep, UserDep
from app.core.ratelimit import enforce
from app.core.security import issue_session
from app.integrations import google_oauth
from app.models import AppUser
from app.schemas import DevLoginIn, SessionOut, UserOut
from app.services.quota import plan_of

router = APIRouter(prefix="/v1", tags=["auth"])


def _set_cookie(response: Response, token: str, secure: bool, max_age: int) -> None:
    response.set_cookie(
        "zn_session", token, httponly=True, secure=secure, samesite="lax", max_age=max_age
    )


async def _user_out(session: SessionDep, user: AppUser) -> UserOut:
    out = UserOut.model_validate(user)
    out.plan = await plan_of(session, user.id)
    return out


@router.post("/auth/dev-login", response_model=SessionOut, operation_id="devLogin")
async def dev_login(
    body: DevLoginIn,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
) -> SessionOut:
    """Passwordless login for local/dev/E2E/load tests. Disabled in prod."""
    if settings.env == "prod" or not settings.dev_login_enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "not_found")
    await enforce(request.app.state.redis, f"devlogin:{body.email}", 600)
    user = await session.scalar(select(AppUser).where(AppUser.email == body.email))
    if user is None:
        user = AppUser(email=body.email, display_name=body.display_name)
        session.add(user)
        await session.commit()
    token = issue_session(settings, user.id)
    _set_cookie(response, token, settings.env != "local", settings.session_ttl_seconds)
    return SessionOut(token=token, user=await _user_out(session, user))


@router.get("/auth/google/start", operation_id="googleStart", status_code=307)
async def google_start(settings: SettingsDep) -> RedirectResponse:
    state = secrets.token_urlsafe(24)
    resp = RedirectResponse(google_oauth.authorize_url(settings, state), status_code=307)
    resp.set_cookie(
        "zn_oauth_state", state, httponly=True, secure=True, samesite="lax", max_age=600
    )
    return resp


@router.get("/auth/google/callback", operation_id="googleCallback", status_code=307)
async def google_callback(
    code: Annotated[str, Query()],
    state: Annotated[str, Query()],
    session: SessionDep,
    settings: SettingsDep,
    zn_oauth_state: Annotated[str | None, Cookie()] = None,
) -> RedirectResponse:
    if not zn_oauth_state or not secrets.compare_digest(state, zn_oauth_state):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "bad_oauth_state")
    ident = await google_oauth.exchange_code(settings, code)
    user = await session.scalar(select(AppUser).where(AppUser.google_sub == ident.sub))
    if user is None:
        user = await session.scalar(select(AppUser).where(AppUser.email == ident.email))
    if user is None:
        user = AppUser(email=ident.email, display_name=ident.name)
        session.add(user)
    user.google_sub = ident.sub
    await session.commit()
    resp = RedirectResponse(f"{settings.public_web_url}/app", status_code=307)
    _set_cookie(resp, issue_session(settings, user.id), True, settings.session_ttl_seconds)
    resp.delete_cookie("zn_oauth_state")
    return resp


@router.post("/auth/logout", status_code=204, operation_id="logout")
async def logout(response: Response) -> Response:
    response.delete_cookie("zn_session")
    response.status_code = 204
    return response


@router.get("/me", response_model=UserOut, operation_id="getMe")
async def me(user: UserDep, session: SessionDep) -> UserOut:
    return await _user_out(session, user)
