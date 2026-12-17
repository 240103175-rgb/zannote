import logging
from typing import Any

import httpx
import pytest
import respx

from telegram_devbot import bot


class FakeTelegram:
    def __init__(self) -> None:
        self.sent: list[str] = []

    def send(self, chat_id: int, text: str) -> None:
        self.sent.append(text)

    def download(self, file_id: str) -> bytes:
        return b"ogg"


class FakeRunner:
    def __init__(self) -> None:
        self.started: list[str] = []

    def start(self, text: str, source: str, chat_id: int) -> None:
        self.started.append(text)


@pytest.fixture
def devbot(monkeypatch: pytest.MonkeyPatch) -> Any:
    runner = FakeRunner()
    monkeypatch.setenv("DEVBOT_ALLOWED_CHATS", "7")
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(bot, "build_runner", lambda notify: runner)
    b = bot.DevBot(FakeTelegram())  # type: ignore[arg-type]
    monkeypatch.setattr(b, "_bg", lambda fn: fn())
    return b


VOICE = {"message": {"chat": {"id": 7}, "voice": {"file_id": "f"}}}


@respx.mock
def test_voice_is_transcribed_with_the_configured_model(devbot: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_BASE_URL", "https://relay.test/v1beta")
    monkeypatch.setenv("GEMINI_MODEL", "model-x")
    body = {"candidates": [{"content": {"parts": [{"text": "Добавь кнопку"}]}}]}
    respx.post("https://relay.test/v1beta/models/model-x:generateContent").mock(
        return_value=httpx.Response(200, json=body)
    )
    devbot.handle(VOICE)
    assert devbot.runner.started == ["Добавь кнопку"]


@respx.mock
def test_failed_transcription_is_answered_and_starts_nothing(devbot: Any) -> None:
    respx.post(url__regex=r".*:generateContent").mock(return_value=httpx.Response(404))
    devbot.handle(VOICE)
    assert "текстом" in devbot.tg.sent[-1]
    assert devbot.runner.started == []


def test_strangers_cannot_start_a_run(devbot: Any) -> None:
    devbot.handle({"message": {"chat": {"id": 8}, "text": "удали всё"}})
    assert devbot.runner.started == []


def test_token_never_reaches_the_log_or_the_agents(monkeypatch: pytest.MonkeyPatch) -> None:
    """httpx logs request URLs at INFO, and Telegram URLs contain the token."""
    monkeypatch.setenv("DEVBOT_TOKEN", "123:secret")
    seen: dict[str, Any] = {}

    class Polling:
        def __init__(self, tg: Any) -> None:
            seen["env"] = bot.os.environ.get("DEVBOT_TOKEN")

        def poll(self) -> None:
            seen["polled"] = True

    monkeypatch.setattr(bot, "DevBot", Polling)
    monkeypatch.setattr(bot.Telegram, "call", lambda self, method, **_: {"username": "zannote_dev_bot"})
    bot.main()
    assert seen == {"env": None, "polled": True}  # agents inherit the environment
    assert not logging.getLogger("httpx").isEnabledFor(logging.INFO)


def test_wrong_token_stops_with_a_clear_message(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DEVBOT_TOKEN", "123:wrong")
    monkeypatch.setattr(bot.Telegram, "call", lambda self, method, **_: None)
    with pytest.raises(SystemExit, match="BotFather"):
        bot.main()
