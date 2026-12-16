"""Product Telegram bot: link account via deep link, then ask the latest notebook from chat."""

from __future__ import annotations

import secrets
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Header, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import SessionDep, SettingsDep, UserDep
from app.core.ratelimit import enforce
from app.integrations import telegram
from app.integrations.gemini import get_llm
from app.models import AnswerStatus, AppUser, Channel, Notebook, NotebookMember, WebhookEvent
from app.schemas import TelegramLinkOut, WebhookAck
from app.services import qa

router = APIRouter(prefix="/v1", tags=["telegram"])
BOT_USERNAME = "ZanNoteBot"
LINK_TTL = 600


@router.post("/telegram/link", response_model=TelegramLinkOut, operation_id="createTelegramLink")
async def create_link(request: Request, user: UserDep) -> TelegramLinkOut:
    token = secrets.token_urlsafe(16)
    await request.app.state.redis.set(f"tglink:{token}", str(user.id), ex=LINK_TTL)
    return TelegramLinkOut(deep_link=f"https://t.me/{BOT_USERNAME}?start={token}")


@router.delete("/telegram/link", status_code=204, operation_id="unlinkTelegram")
async def unlink(user: UserDep, session: SessionDep) -> Response:
    user.telegram_chat_id = None
    await session.commit()
    return Response(status_code=204)


def _format(answer: Any) -> str:
    if answer.status == AnswerStatus.llm_unavailable:
        return (
            "Модель сейчас перегружена и не ответила. Вопрос не списан с лимита — "
            "отправьте его ещё раз через минуту."
        )
    if answer.status != AnswerStatus.ok:
        return "В источниках блокнота нет ответа на этот вопрос. Добавьте нужный закон на сайте."
    lines = []
    for s in answer.sentences:
        refs = "; ".join(f"{c.source_title}, {c.path}" for c in s.citations)
        lines.append(f"• {s.text}\n  ↳ {refs}")
    return "\n".join(lines) + "\n\nНе является юридической консультацией."


async def _handle_text(
    request: Request, session: SessionDep, settings: SettingsDep, chat_id: int, text: str
) -> str:
    if text.startswith("/start"):
        token = text.removeprefix("/start").strip()
        uid = await request.app.state.redis.getdel(f"tglink:{token}") if token else None
        if not uid:
            return "Откройте ссылку «Подключить Telegram» в настройках ZanNote."
        user = await session.get(
            AppUser, uuid.UUID(uid.decode() if isinstance(uid, bytes) else uid)
        )
        if user is None:
            return "Аккаунт не найден."
        user.telegram_chat_id = chat_id
        await session.commit()
        return "Готово! Задайте вопрос — я отвечу по вашему последнему блокноту."
    user = await session.scalar(select(AppUser).where(AppUser.telegram_chat_id == chat_id))
    if user is None:
        return "Сначала подключите аккаунт: ZanNote → Настройки → Telegram."
    await enforce(request.app.state.redis, f"ask:{user.id}", settings.rate_limit_per_minute)
    nb_id = await session.scalar(
        select(Notebook.id)
        .join(NotebookMember, NotebookMember.notebook_id == Notebook.id)
        .where(NotebookMember.user_id == user.id, Notebook.deleted_at.is_(None))
        .order_by(Notebook.created_at.desc())
        .limit(1)
    )
    if nb_id is None:
        return "У вас пока нет блокнотов. Создайте его на сайте."
    answer = await qa.ask(
        session,
        get_llm(settings),
        settings,
        notebook_id=nb_id,
        user_id=user.id,
        text=text[:2000],
        channel=Channel.telegram,
    )
    return _format(answer)


@router.post(
    "/webhooks/telegram",
    response_model=WebhookAck,
    operation_id="telegramWebhook",
    tags=["webhooks"],
)
async def telegram_webhook(
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    x_telegram_bot_api_secret_token: Annotated[str | None, Header()] = None,
) -> WebhookAck:
    expected = settings.telegram_webhook_secret.get_secret_value()
    if not x_telegram_bot_api_secret_token or not secrets.compare_digest(
        x_telegram_bot_api_secret_token, expected
    ):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "bad_secret")
    update = await request.json()
    inserted = await session.execute(
        insert(WebhookEvent)
        .values(provider="telegram", event_id=str(update.get("update_id")), payload_sha256="-")
        .on_conflict_do_nothing()
        .returning(WebhookEvent.event_id)
    )
    await session.commit()
    if inserted.first() is None:
        return WebhookAck(duplicate=True)
    message = update.get("message") or {}
    text, chat_id = message.get("text"), (message.get("chat") or {}).get("id")
    if not text or chat_id is None:
        return WebhookAck()
    try:
        reply = await _handle_text(request, session, settings, int(chat_id), text)
    except HTTPException as exc:
        reply = (
            "Лимит вопросов исчерпан."
            if exc.status_code == 402
            else "Слишком часто, подождите минуту."
        )
    await telegram.send_message(settings, int(chat_id), reply)
    return WebhookAck()
