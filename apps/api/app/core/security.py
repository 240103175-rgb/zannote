"""Session tokens (HS256 JWT), password hashing (scrypt), webhook signature checks.

Passwords are never stored or logged in plain text: only a salted scrypt hash.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import time
import uuid
from typing import NamedTuple

import jwt

from app.core.config import Settings


class SessionClaims(NamedTuple):
    user_id: uuid.UUID
    version: int


def issue_session(settings: Settings, user_id: uuid.UUID, version: int = 0) -> str:
    now = int(time.time())
    payload = {
        "sub": str(user_id),
        "v": version,
        "iat": now,
        "exp": now + settings.session_ttl_seconds,
    }
    return jwt.encode(payload, settings.session_secret.get_secret_value(), algorithm="HS256")


def read_session_claims(settings: Settings, token: str) -> SessionClaims | None:
    try:
        payload = jwt.decode(
            token, settings.session_secret.get_secret_value(), algorithms=["HS256"]
        )
        return SessionClaims(uuid.UUID(payload["sub"]), int(payload.get("v", 0)))
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        return None


ADMIN_AUDIENCE = "zannote-admin"


def issue_admin_token(settings: Settings, user_id: uuid.UUID, version: int = 0) -> str:
    """Admin step-up token (#319): a separate audience, so it never works as a user session
    and a user session never works as an admin token."""
    now = int(time.time())
    payload = {
        "sub": str(user_id),
        "v": version,
        "aud": ADMIN_AUDIENCE,
        "iat": now,
        "exp": now + settings.admin_session_ttl_seconds,
    }
    return jwt.encode(payload, settings.session_secret.get_secret_value(), algorithm="HS256")


def read_admin_claims(settings: Settings, token: str) -> SessionClaims | None:
    try:
        payload = jwt.decode(
            token,
            settings.session_secret.get_secret_value(),
            algorithms=["HS256"],
            audience=ADMIN_AUDIENCE,
        )
        return SessionClaims(uuid.UUID(payload["sub"]), int(payload.get("v", 0)))
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        return None


def read_session(settings: Settings, token: str) -> uuid.UUID | None:
    claims = read_session_claims(settings, token)
    return claims.user_id if claims else None


# scrypt cost: N=2^14, r=8, p=1 (~16 MB, ~50 ms per hash). maxmem must cover 128*N*r.
_N, _R, _P = 2**14, 8, 1
_MAXMEM = 64 * 1024 * 1024


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(
        password.encode(), salt=salt, n=_N, r=_R, p=_P, maxmem=_MAXMEM, dklen=32
    )
    return "$".join(
        [
            "scrypt",
            str(_N),
            str(_R),
            str(_P),
            base64.b64encode(salt).decode(),
            base64.b64encode(digest).decode(),
        ]
    )


def verify_password(password: str, stored: str | None) -> bool:
    if not stored:
        return False
    try:
        algo, n, r, p, salt_b64, digest_b64 = stored.split("$")
        if algo != "scrypt":
            return False
        expected = base64.b64decode(digest_b64)
        actual = hashlib.scrypt(
            password.encode(),
            salt=base64.b64decode(salt_b64),
            n=int(n),
            r=int(r),
            p=int(p),
            maxmem=_MAXMEM,
            dklen=len(expected),
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


def verify_standard_webhook(
    secret: str,
    msg_id: str,
    timestamp: str,
    body: bytes,
    signature_header: str,
    *,
    tolerance_s: int = 300,
    now: float | None = None,
) -> bool:
    """Standard Webhooks spec (used by Polar): HMAC-SHA256 over `id.timestamp.body`.

    `signature_header` is a space-separated list like "v1,<base64sig> v1,<other>".
    """
    try:
        ts = int(timestamp)
    except ValueError:
        return False
    if abs((now or time.time()) - ts) > tolerance_s:
        return False
    key = secret.removeprefix("whsec_")
    try:
        key_bytes = base64.b64decode(key, validate=True)
    except ValueError:
        key_bytes = key.encode()
    signed = f"{msg_id}.{timestamp}.".encode() + body
    expected = base64.b64encode(hmac.new(key_bytes, signed, hashlib.sha256).digest()).decode()
    for part in signature_header.split():
        version, _, sig = part.partition(",")
        if version == "v1" and hmac.compare_digest(sig, expected):
            return True
    return False


def sign_standard_webhook(secret: str, msg_id: str, timestamp: str, body: bytes) -> str:
    """Test/helper counterpart of `verify_standard_webhook`."""
    key = secret.removeprefix("whsec_")
    try:
        key_bytes = base64.b64decode(key, validate=True)
    except ValueError:
        key_bytes = key.encode()
    signed = f"{msg_id}.{timestamp}.".encode() + body
    return "v1," + base64.b64encode(hmac.new(key_bytes, signed, hashlib.sha256).digest()).decode()
