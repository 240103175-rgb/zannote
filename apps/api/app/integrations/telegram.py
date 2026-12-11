"""Telegram Bot API client (product bot: ask your notebook from Telegram)."""

from __future__ import annotations

import httpx
import structlog

from app.core.config import Settings
from app.core.resilience import CircuitBreaker, RetryableError, RetryPolicy, resilient

log = structlog.get_logger()
_breaker = CircuitBreaker("telegram", failure_threshold=10, reset_after_s=30)
SENT: list[tuple[int, str]] = []  # fake-mode outbox, inspected by tests


async def send_message(settings: Settings, chat_id: int, text: str) -> None:
    if settings.telegram_mode == "fake":
        SENT.append((chat_id, text))
        return
    token = settings.telegram_bot_token.get_secret_value()
    async with httpx.AsyncClient(base_url=f"https://api.telegram.org/bot{token}") as c:

        async def _call() -> None:
            r = await c.post(
                "/sendMessage",
                json={"chat_id": chat_id, "text": text[:4096], "disable_web_page_preview": True},
            )
            if r.status_code == 429 or r.status_code >= 500:
                raise RetryableError(f"telegram {r.status_code}")
            r.raise_for_status()

        await resilient(
            "telegram", _call, policy=RetryPolicy(attempts=3, timeout_s=5), breaker=_breaker
        )
