"""Password hashing and versioned session tokens (no IO)."""

from __future__ import annotations

import uuid

from app.core.config import Settings
from app.core.security import (
    hash_password,
    issue_session,
    read_session,
    read_session_claims,
    verify_password,
)


def test_password_hash_roundtrip_and_salt() -> None:
    h1, h2 = hash_password("correct horse"), hash_password("correct horse")
    assert h1 != h2  # random salt
    assert h1.startswith("scrypt$") and "correct horse" not in h1
    assert verify_password("correct horse", h1)
    assert not verify_password("wrong horse", h1)


def test_verify_rejects_missing_or_malformed_hash() -> None:
    assert not verify_password("x", None)
    assert not verify_password("x", "")
    assert not verify_password("x", "bcrypt$whatever")
    assert not verify_password("x", "scrypt$not$enough")


def test_session_carries_version() -> None:
    s = Settings()
    uid = uuid.uuid4()
    claims = read_session_claims(s, issue_session(s, uid, 3))
    assert claims is not None and claims.user_id == uid and claims.version == 3
    assert read_session(s, issue_session(s, uid)) == uid
    assert read_session_claims(s, "garbage") is None
