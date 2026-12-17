from __future__ import annotations

import secrets
from datetime import UTC, datetime
from typing import Annotated

import structlog
from fastapi import APIRouter, Cookie, HTTPException, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy import delete, func, select, update

from app.api.deps import ADMIN_COOKIE, AdminDep, SessionDep, SettingsDep, UserDep
from app.core.config import Settings, get_settings
from app.core.ratelimit import enforce
from app.core.security import (
    hash_password,
    issue_admin_token,
    issue_session,
    verify_password,
)
from app.integrations import google_oauth
from app.models import AppUser, Notebook, NotebookMember, SavedArticle, Subscription
from app.schemas import (
    AuthProvidersOut,
    DeleteAccountIn,
    DevLoginIn,
    LoginIn,
    PasswordChangeIn,
    ProfileIn,
    RegisterIn,
    SessionOut,
    UserOut,
)
from app.services.admin import is_admin
from app.services.quota import plan_of

router = APIRouter(prefix="/v1", tags=["auth"])

# verified against when the email is unknown, so "no such user" and "wrong password" take
# the same time (no account enumeration by timing)
log = structlog.get_logger()
_DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def _norm(email: str) -> str:
    return email.strip().lower()


HINT_COOKIE = "zn_signed_in"


def _set_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        "zn_session",
        token,
        httponly=True,
        secure=settings.env != "local",
        samesite="lax",
        max_age=settings.session_ttl_seconds,
    )
    # Readable by the web app, carries nothing secret: only "someone is signed in here".
    response.set_cookie(
        HINT_COOKIE,
        "1",
        httponly=False,
        secure=settings.env != "local",
        samesite="lax",
        max_age=settings.session_ttl_seconds,
        domain=settings.cookie_domain,
    )


def _clear_cookies(response: Response, settings: Settings) -> None:
    response.delete_cookie("zn_session")
    response.delete_cookie(HINT_COOKIE, domain=settings.cookie_domain)
    response.delete_cookie(ADMIN_COOKIE, path=ADMIN_PATH)


async def _user_out(session: SessionDep, user: AppUser) -> UserOut:
    out = UserOut.model_validate(user)
    out.plan = await plan_of(session, user.id)
    out.has_password = user.password_hash is not None
    out.has_google = user.google_sub is not None
    out.telegram_linked = user.telegram_chat_id is not None
    out.is_admin = is_admin(get_settings(), user)
    return out


async def _start_session(
    session: SessionDep, settings: Settings, response: Response, user: AppUser
) -> SessionOut:
    token = issue_session(settings, user.id, user.token_version)
    _set_cookie(response, token, settings)
    return SessionOut(token=token, user=await _user_out(session, user))


async def _by_email(session: SessionDep, email: str) -> AppUser | None:
    return await session.scalar(select(AppUser).where(func.lower(AppUser.email) == _norm(email)))


@router.get("/auth/providers", response_model=AuthProvidersOut, operation_id="authProviders")
async def providers(settings: SettingsDep) -> AuthProvidersOut:
    """Which sign-in methods this deployment offers (the login page renders only these)."""
    return AuthProvidersOut(
        google=bool(settings.google_client_id),
        dev_login=settings.env != "prod" and settings.dev_login_enabled,
    )


@router.post("/auth/register", response_model=SessionOut, status_code=201, operation_id="register")
async def register(
    body: RegisterIn,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
) -> SessionOut:
    email = _norm(body.email)
    ip = request.client.host if request.client else "-"
    await enforce(request.app.state.redis, f"register:{ip}", settings.register_limit_per_minute)
    if await _by_email(session, email) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "email_taken")
    user = AppUser(
        email=email,
        display_name=body.display_name.strip(),
        password_hash=hash_password(body.password),
        visitor_id=body.visitor_id,
    )
    session.add(user)
    await session.commit()
    response.status_code = 201
    return await _start_session(session, settings, response, user)


@router.post("/auth/login", response_model=SessionOut, operation_id="login")
async def login(
    body: LoginIn,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
) -> SessionOut:
    email = _norm(body.email)
    await enforce(request.app.state.redis, f"login:{email}", 10)
    user = await _by_email(session, email)
    ok = verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if user is None or not ok or user.deleted_at is not None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid_credentials")
    return await _start_session(session, settings, response, user)


ADMIN_PATH = "/v1/admin"


class AdminSessionOut(BaseModel):
    """The separate admin login (#319); `expires_in` is how long one admin login lasts, s."""

    user: UserOut
    expires_in: int


@router.post(
    "/admin/login", response_model=AdminSessionOut, operation_id="adminLogin", tags=["admin"]
)
async def admin_login(
    body: LoginIn,
    request: Request,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
) -> AdminSessionOut:
    """Admin step-up: password again, every time, on its own short-lived cookie.

    Wrong password: 401 `invalid_credentials`; a correct password of a non-admin: 403
    `admin_only`. Also starts the ordinary session, so /admin/login works on its own.
    """
    email = _norm(body.email)
    ip = request.client.host if request.client else "unknown"
    limit = settings.admin_login_limit_per_minute
    await enforce(request.app.state.redis, f"admin-login:{ip}", limit)
    await enforce(request.app.state.redis, f"admin-login:{email}", limit)
    user = await _by_email(session, email)
    ok = verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if user is None or not ok or user.deleted_at is not None:
        log.warning("admin_login_failed")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid_credentials")
    if not is_admin(settings, user):
        log.warning("admin_login_not_admin", user_id=str(user.id))
        raise HTTPException(status.HTTP_403_FORBIDDEN, "admin_only")
    await _start_session(session, settings, response, user)
    response.set_cookie(
        ADMIN_COOKIE,
        issue_admin_token(settings, user.id, user.token_version),
        httponly=True,
        secure=settings.env != "local",
        samesite="strict",
        max_age=settings.admin_session_ttl_seconds,
        path=ADMIN_PATH,
    )
    log.info("admin_login", user_id=str(user.id))
    return AdminSessionOut(
        user=await _user_out(session, user), expires_in=settings.admin_session_ttl_seconds
    )


@router.get(
    "/admin/session", response_model=AdminSessionOut, operation_id="adminSession", tags=["admin"]
)
async def admin_session(
    user: AdminDep, session: SessionDep, settings: SettingsDep
) -> AdminSessionOut:
    """200 while the admin login is valid; 401 `admin_reauth_required` when it is not."""
    return AdminSessionOut(
        user=await _user_out(session, user), expires_in=settings.admin_session_ttl_seconds
    )


@router.delete("/admin/session", status_code=204, operation_id="adminLogout", tags=["admin"])
async def admin_logout(response: Response) -> Response:
    """Leave the admin area; the ordinary session stays."""
    response.delete_cookie(ADMIN_COOKIE, path=ADMIN_PATH)
    response.status_code = 204
    return response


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
    if user.deleted_at is not None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid_credentials")
    return await _start_session(session, settings, response, user)


@router.get("/auth/google/start", operation_id="googleStart", status_code=307)
async def google_start(settings: SettingsDep) -> RedirectResponse:
    if not settings.google_client_id:
        return RedirectResponse(
            f"{settings.public_web_url}/login?error=google_not_configured", status_code=307
        )
    state = secrets.token_urlsafe(24)
    resp = RedirectResponse(google_oauth.authorize_url(settings, state), status_code=307)
    resp.set_cookie(
        "zn_oauth_state",
        state,
        httponly=True,
        secure=settings.env != "local",
        samesite="lax",
        max_age=600,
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
        user = await _by_email(session, ident.email)
    if user is None:
        user = AppUser(email=_norm(ident.email), display_name=ident.name)
        session.add(user)
    if user.deleted_at is not None:
        return RedirectResponse(
            f"{settings.public_web_url}/login?error=account_deleted", status_code=307
        )
    user.google_sub = ident.sub
    await session.commit()
    resp = RedirectResponse(f"{settings.public_web_url}/app", status_code=307)
    _set_cookie(resp, issue_session(settings, user.id, user.token_version), settings)
    resp.delete_cookie("zn_oauth_state")
    return resp


@router.post("/auth/logout", status_code=204, operation_id="logout")
async def logout(response: Response, settings: SettingsDep) -> Response:
    _clear_cookies(response, settings)
    response.status_code = 204
    return response


@router.post("/auth/logout-all", response_model=SessionOut, operation_id="logoutEverywhere")
async def logout_everywhere(
    user: UserDep, response: Response, session: SessionDep, settings: SettingsDep
) -> SessionOut:
    """Invalidate every session of this user (other browsers, Telegram excluded) except this one."""
    user.token_version += 1
    await session.commit()
    return await _start_session(session, settings, response, user)


@router.get("/me", response_model=UserOut, operation_id="getMe")
async def me(user: UserDep, session: SessionDep) -> UserOut:
    return await _user_out(session, user)


@router.patch("/me", response_model=UserOut, operation_id="updateMe")
async def update_me(body: ProfileIn, user: UserDep, session: SessionDep) -> UserOut:
    if body.display_name is not None:
        user.display_name = body.display_name.strip()
    if body.locale is not None:
        user.locale = body.locale
    if body.ui_lang is not None:
        user.ui_lang = body.ui_lang
    await session.commit()
    return await _user_out(session, user)


@router.post("/me/password", response_model=SessionOut, operation_id="changePassword")
async def change_password(
    body: PasswordChangeIn,
    request: Request,
    user: UserDep,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
) -> SessionOut:
    """Set (Google-only accounts) or change the password. Signs out every other session."""
    await enforce(request.app.state.redis, f"pwchange:{user.id}", 10)
    if user.password_hash is not None and not verify_password(
        body.current_password or "", user.password_hash
    ):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "wrong_current_password")
    user.password_hash = hash_password(body.new_password)
    user.token_version += 1
    await session.commit()
    return await _start_session(session, settings, response, user)


@router.post("/me/delete", status_code=204, operation_id="deleteAccount")
async def delete_account(
    body: DeleteAccountIn,
    user: UserDep,
    response: Response,
    session: SessionDep,
    settings: SettingsDep,
) -> Response:
    """Anonymise the account, drop its notebooks and subscription. Cannot be undone."""
    if _norm(body.confirm_email) != _norm(user.email):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "confirm_email_mismatch")
    now = datetime.now(UTC)
    await session.execute(
        update(Notebook)
        .where(Notebook.owner_id == user.id, Notebook.deleted_at.is_(None))
        .values(deleted_at=now)
    )
    # personal data with no notebook to wait in the trash: gone now (#339); the account's own
    # notebooks are erased by the next retention run, since nobody can restore them
    await session.execute(delete(SavedArticle).where(SavedArticle.user_id == user.id))
    await session.execute(delete(NotebookMember).where(NotebookMember.user_id == user.id))
    sub = await session.get(Subscription, user.id)
    if sub is not None:
        sub.status = "canceled"
    user.email = f"deleted-{user.id}@deleted.zannote.kz"
    user.display_name = "Удалённый пользователь"
    user.password_hash = None
    user.google_sub = None
    user.telegram_chat_id = None
    user.visitor_id = None
    user.deleted_at = now
    user.token_version += 1
    await session.commit()
    _clear_cookies(response, settings)
    response.status_code = 204
    return response
