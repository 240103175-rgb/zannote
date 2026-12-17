"""Phone → dev pipeline: Telegram text or voice message triggers the orchestrator graph.

Runs next to the orchestrator (needs the repo, `gh` and `claude` CLIs). Long polling, so no
public endpoint is required. Only chat ids in DEVBOT_ALLOWED_CHATS may trigger runs.

    DEVBOT_TOKEN=... DEVBOT_ALLOWED_CHATS=123,456 GEMINI_API_KEY=... \
      uv run python -m telegram_devbot.bot

Setup, step by step: docs/agents/TELEGRAM_BOT.ru.md
"""

from __future__ import annotations

import base64
import logging
import os
import threading
import time
from typing import Any

import httpx

from orchestrator.cli import build_runner
from orchestrator.store import Run

log = logging.getLogger("devbot")
TG = "https://api.telegram.org"
GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
GEMINI_MODEL = "gemini-3.5-flash-lite"  # same default as apps/api/app/core/config.py
TRANSCRIBE_PROMPT = (
    "Transcribe this voice message verbatim. It is a feature request or bug report for a web "
    "app, spoken in Russian, Kazakh or English. Return only the transcript text."
)


class Telegram:
    def __init__(self, token: str) -> None:
        self.base = f"{TG}/bot{token}"
        self.file_base = f"{TG}/file/bot{token}"
        self.http = httpx.Client(timeout=70)

    def call(self, method: str, **params: Any) -> Any:
        for attempt in range(3):
            try:
                r = self.http.post(f"{self.base}/{method}", json=params)
                if r.status_code == 429 or r.status_code >= 500:
                    raise httpx.HTTPStatusError("retry", request=r.request, response=r)
                return r.json().get("result")
            except httpx.HTTPError:
                time.sleep(2**attempt)
        return None

    def send(self, chat_id: int, text: str) -> None:
        self.call("sendMessage", chat_id=chat_id, text=text[:4000], disable_web_page_preview=True)

    def download(self, file_id: str) -> bytes:
        info = self.call("getFile", file_id=file_id) or {}
        return self.http.get(f"{self.file_base}/{info['file_path']}").content


def gemini_url() -> str:
    base = os.environ.get("GEMINI_BASE_URL") or GEMINI_BASE_URL
    return f"{base.rstrip('/')}/models/{os.environ.get('GEMINI_MODEL') or GEMINI_MODEL}:generateContent"


def transcribe(audio: bytes, mime: str = "audio/ogg") -> str:
    """Speech-to-text via Gemini (multimodal audio input)."""
    key = os.environ["GEMINI_API_KEY"]
    body = {
        "contents": [
            {
                "parts": [
                    {"text": TRANSCRIBE_PROMPT},
                    {"inline_data": {"mime_type": mime, "data": base64.b64encode(audio).decode()}},
                ]
            }
        ]
    }
    r = httpx.post(
        gemini_url(),
        headers={"x-goog-api-key": key},
        json=body,
        timeout=60,
    )
    r.raise_for_status()
    return str(r.json()["candidates"][0]["content"]["parts"][0]["text"]).strip()


def allowed_chats() -> set[int]:
    return {int(x) for x in os.environ.get("DEVBOT_ALLOWED_CHATS", "").split(",") if x.strip()}


class DevBot:
    def __init__(self, tg: Telegram) -> None:
        self.tg = tg
        self.runner = build_runner(notify=self.notify)
        self.allowed = allowed_chats()

    def notify(self, run: Run, msg: str) -> None:
        chat = run.context.get("chat_id")
        if chat:
            self.tg.send(int(chat), f"[{run.id}] {msg}")

    def handle(self, update: dict[str, Any]) -> None:
        msg = update.get("message") or {}
        chat_id = (msg.get("chat") or {}).get("id")
        if chat_id is None:
            return
        if chat_id not in self.allowed:
            self.tg.send(chat_id, "Этот бот только для команды ZanNote.")
            return
        text = msg.get("text") or ""
        if msg.get("voice"):
            self.tg.send(chat_id, "🎙 Расшифровываю голосовое…")
            try:
                text = transcribe(self.tg.download(msg["voice"]["file_id"]))
            except (httpx.HTTPError, LookupError) as exc:
                log.warning("transcription failed: %s", type(exc).__name__)
                self.tg.send(chat_id, "Не получилось расшифровать голосовое. Напишите задачу текстом.")
                return
            self.tg.send(chat_id, f"📝 Понял так: «{text}»")
        if text.startswith(("/approve", "/decline")):
            cmd, _, run_id = text.partition(" ")
            self._bg(lambda: self.runner.approve(run_id.strip(), approved=cmd == "/approve"))
        elif text.startswith("/status"):
            run = self.runner.store.load(text.split()[1])
            self.tg.send(
                chat_id, f"{run.id}: {run.status} @ {run.node}, ${run.cost_usd:.2f}, PR {run.pr_url}"
            )
        elif text and not text.startswith("/"):
            self._bg(lambda: self.runner.start(text, "phone", chat_id=chat_id))

    def _bg(self, fn: Any) -> None:
        threading.Thread(target=fn, daemon=True).start()

    def poll(self) -> None:
        offset = 0
        while True:
            updates = self.tg.call("getUpdates", offset=offset, timeout=60) or []
            for u in updates:
                offset = u["update_id"] + 1
                try:
                    self.handle(u)
                except Exception:
                    log.exception("update failed")


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    # httpx logs every URL at INFO, and Telegram URLs contain the bot token
    logging.getLogger("httpx").setLevel(logging.WARNING)
    # out of the environment, so the agents started by the orchestrator do not inherit it
    tg = Telegram(os.environ.pop("DEVBOT_TOKEN"))
    me = tg.call("getMe")
    if not me:
        raise SystemExit("Telegram не принял токен. Проверьте его в @BotFather и запустите снова.")
    log.info("@%s is listening, allowed chats: %d", me.get("username"), len(allowed_chats()))
    DevBot(tg).poll()


if __name__ == "__main__":
    main()
