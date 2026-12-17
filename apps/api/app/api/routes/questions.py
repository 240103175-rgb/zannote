from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, status
from sqlalchemy import select, tuple_

from app.api.deps import SessionDep, SettingsDep, UserDep, require_role
from app.core.ratelimit import enforce
from app.integrations.gemini import get_llm
from app.models import Answer, AnswerStatus, Question, Role
from app.schemas import AnswerList, AnswerOut, PublishOut, QuestionIn
from app.services import qa

router = APIRouter(prefix="/v1", tags=["questions"])


@router.post(
    "/notebooks/{notebook_id}/questions",
    response_model=AnswerOut,
    status_code=201,
    operation_id="askQuestion",
)
async def ask_question(
    notebook_id: uuid.UUID,
    body: QuestionIn,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
) -> AnswerOut:
    await require_role(session, notebook_id, user, Role.viewer)
    await enforce(request.app.state.redis, f"ask:{user.id}", settings.rate_limit_per_minute)
    return await qa.ask(
        session,
        get_llm(settings),
        settings,
        notebook_id=notebook_id,
        user_id=user.id,
        text=body.text,
    )


@router.get(
    "/notebooks/{notebook_id}/answers", response_model=AnswerList, operation_id="listAnswers"
)
async def list_answers(
    notebook_id: uuid.UUID,
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    before: Annotated[uuid.UUID | None, Query(description="id of the oldest answer seen")] = None,
) -> AnswerList:
    """The user's answers in this notebook, newest first, a page at a time (#367).

    Keyset on (created_at, id): answers with the same timestamp are neither repeated nor skipped.
    """
    await require_role(session, notebook_id, user, Role.viewer)
    query = (
        select(Answer, Question)
        .join(Question, Question.id == Answer.question_id)
        .where(Question.notebook_id == notebook_id, Question.user_id == user.id)
    )
    if before is not None:
        cursor = await _answer_for_owner(session, before, user)
        if cursor[1].notebook_id != notebook_id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "answer_not_found")
        query = query.where(
            tuple_(Answer.created_at, Answer.id) < (cursor[0].created_at, cursor[0].id)
        )
    rows = list(
        await session.execute(
            query.order_by(Answer.created_at.desc(), Answer.id.desc()).limit(limit + 1)
        )
    )
    page = rows[:limit]
    return AnswerList(
        items=[await qa.render_answer(session, a, q) for a, q in page], has_more=len(rows) > limit
    )


async def _answer_for_owner(
    session: SessionDep, answer_id: uuid.UUID, user: UserDep
) -> tuple[Answer, Question]:
    row = (
        await session.execute(
            select(Answer, Question)
            .join(Question, Question.id == Answer.question_id)
            .where(Answer.id == answer_id)
        )
    ).first()
    if row is None or row[1].user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "answer_not_found")
    return row[0], row[1]


@router.post(
    "/answers/{answer_id}/publish", response_model=PublishOut, operation_id="publishAnswer"
)
async def publish_answer(
    answer_id: uuid.UUID, user: UserDep, session: SessionDep, settings: SettingsDep
) -> PublishOut:
    """Growth loop: a public, indexable page for a verified answer (question + citations)."""
    answer, _ = await _answer_for_owner(session, answer_id, user)
    if answer.status != AnswerStatus.ok:
        raise HTTPException(status.HTTP_409_CONFLICT, "only_ok_answers_can_be_published")
    if answer.public_slug is None:
        answer.public_slug = qa.new_public_slug()
        await session.commit()
    return PublishOut(
        public_slug=answer.public_slug, url=f"{settings.public_web_url}/a/{answer.public_slug}"
    )


@router.get(
    "/public/answers/{slug}",
    response_model=AnswerOut,
    operation_id="getPublicAnswer",
    tags=["public"],
)
async def get_public_answer(slug: str, session: SessionDep) -> AnswerOut:
    row = (
        await session.execute(
            select(Answer, Question)
            .join(Question, Question.id == Answer.question_id)
            .where(Answer.public_slug == slug)
        )
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "answer_not_found")
    return await qa.render_answer(session, row[0], row[1])
