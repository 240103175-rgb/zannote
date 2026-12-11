"""Session tokens (HS256 JWT), webhook signature checks. No passwords are ever stored."""

from __future__ import annotations

import base64
import hashlib
import hmac
import time
import uuid

import jwt

from app.core.config import Settings


def issue_session(settings: Settings, user_id: uuid.UUID) -> str:
    now = int(time.time())
    payload = {"sub": str(user_id), "iat": now, "exp": now + settings.session_ttl_seconds}
    return jwt.encode(payload, settings.session_secret.get_secret_value(), algorithm="HS256")


def read_session(settings: Settings, token: str) -> uuid.UUID | None:
    try:
        payload = jwt.decode(
            token, settings.session_secret.get_secret_value(), algorithms=["HS256"]
        )
        return uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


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
