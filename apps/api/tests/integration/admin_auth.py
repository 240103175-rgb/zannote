"""Test helper: the two-step admin sign-in (#319) — user session + separate admin login."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select

from app.core.security import hash_password, verify_password
from app.db import get_sessionmaker
from app.models import AppUser

ADMIN_EMAIL = "admin@test.kz"
ADMIN_PASSWORD = "admin-password-1"


async def admin_headers(client: Any, email: str = ADMIN_EMAIL) -> dict[str, str]:
    """Bearer session + X-Admin-Token of an account listed in ZN_ADMINS."""
    r = await client.post("/v1/auth/dev-login", json={"email": email})  # creates it if new
    session_token = r.json()["token"]
    async with get_sessionmaker()() as s:
        user = await s.scalar(select(AppUser).where(AppUser.email == email))
        assert user is not None
        if not verify_password(ADMIN_PASSWORD, user.password_hash):
            user.password_hash = hash_password(ADMIN_PASSWORD)
            await s.commit()
    r = await client.post("/v1/admin/login", json={"email": email, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    admin_token = r.cookies.get("zn_admin")
    assert admin_token
    client.cookies.clear()
    return {"Authorization": f"Bearer {session_token}", "X-Admin-Token": admin_token}
