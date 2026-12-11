"""Google OAuth 2.0 authorization-code flow (OpenID Connect)."""

from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import urlencode

import httpx

from app.core.config import Settings
from app.core.resilience import RetryPolicy, resilient

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105 - public endpoint, not a secret
TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    name: str


def authorize_url(settings: Settings, state: str) -> str:
    params = {
        "client_id": settings.google_client_id,
        "redirect_uri": f"{settings.public_api_url}/v1/auth/google/callback",
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "prompt": "select_account",
    }
    return f"{AUTH_URL}?{urlencode(params)}"


async def exchange_code(
    settings: Settings, code: str, client: httpx.AsyncClient | None = None
) -> GoogleIdentity:
    c = client or httpx.AsyncClient()

    async def _exchange() -> GoogleIdentity:
        tok = await c.post(
            TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret.get_secret_value(),
                "redirect_uri": f"{settings.public_api_url}/v1/auth/google/callback",
                "grant_type": "authorization_code",
            },
        )
        tok.raise_for_status()
        info = await c.get(TOKENINFO_URL, params={"id_token": tok.json()["id_token"]})
        info.raise_for_status()
        claims = info.json()
        if claims.get("aud") != settings.google_client_id:
            raise ValueError("bad_audience")
        if claims.get("email_verified") not in (True, "true"):
            raise ValueError("email_not_verified")
        return GoogleIdentity(claims["sub"], claims["email"], claims.get("name", claims["email"]))

    try:
        return await resilient(
            "google_oauth", _exchange, policy=RetryPolicy(attempts=1, timeout_s=5)
        )
    finally:
        if client is None:
            await c.aclose()
