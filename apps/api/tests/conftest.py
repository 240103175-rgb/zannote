from __future__ import annotations

import os
import subprocess
from collections.abc import AsyncIterator
from pathlib import Path

import pytest

os.environ.setdefault("ZN_ENV", "test")
os.environ.setdefault(
    "ZN_DATABASE_URL", "postgresql+asyncpg://zannote:zannote@localhost:5432/zannote_test"
)
os.environ.setdefault("ZN_REDIS_URL", "redis://localhost:6379/15")
os.environ.setdefault("ZN_LLM_MODE", "fake")
os.environ.setdefault("ZN_POLAR_MODE", "fake")
os.environ.setdefault("ZN_TELEGRAM_MODE", "fake")
os.environ.setdefault("ZN_POLAR_PRODUCT_PRO", "prod_pro")
os.environ.setdefault("ZN_POLAR_PRODUCT_TEAM", "prod_team")
os.environ.setdefault("ZN_ADMINS", "admin@test.kz")
os.environ.setdefault("ZN_ADMIN_LOGIN_LIMIT_PER_MINUTE", "1000")
os.environ.setdefault("ZN_REGISTER_LIMIT_PER_MINUTE", "1000")
os.environ.setdefault("ZN_REVIEW_RETRY_WAIT_S", "0")  # no real pauses between review retries
os.environ.setdefault("ZN_ANSWER_RETRY_WAIT_S", "0")  # nor before a question is asked again

API_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session")
def migrated_db() -> None:
    env = {**os.environ}
    subprocess.run(
        ["alembic", "downgrade", "base"], cwd=API_DIR, env=env, check=True, capture_output=True
    )
    subprocess.run(
        ["alembic", "upgrade", "head"], cwd=API_DIR, env=env, check=True, capture_output=True
    )


@pytest.fixture(scope="session")
async def client(migrated_db: None) -> AsyncIterator[object]:
    import httpx
    from redis.asyncio import Redis

    from app.main import app

    app.state.redis = Redis.from_url(os.environ["ZN_REDIS_URL"])
    await app.state.redis.flushdb()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
    await app.state.redis.aclose()
