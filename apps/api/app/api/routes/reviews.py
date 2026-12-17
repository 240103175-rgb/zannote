"""Contract review: check a contract (one source) clause by clause against the notebook's laws."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, status

from app.api.deps import SessionDep, SettingsDep, UserDep, require_role
from app.core.ratelimit import enforce
from app.models import ContractReview, Role
from app.schemas import FindingPatch, ReviewDetailOut, ReviewIn, ReviewList
from app.services import review as svc
from app.services.workspace import WorkspaceError
from app.workers.queue import enqueue_review

router = APIRouter(prefix="/v1/notebooks/{notebook_id}", tags=["reviews"])


@router.post(
    "/reviews", response_model=ReviewDetailOut, status_code=202, operation_id="startReview"
)
async def start_review(
    notebook_id: uuid.UUID,
    body: ReviewIn,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
) -> ReviewDetailOut:
    """Queue a clause-by-clause check of `source_id` against every other source in the notebook."""
    await require_role(session, notebook_id, user, Role.editor)
    await enforce(
        request.app.state.redis, f"review:{user.id}", max(1, settings.rate_limit_per_minute // 6)
    )
    review = await svc.start_review(
        session,
        notebook_id=notebook_id,
        user_id=user.id,
        source_id=body.source_id,
        mode=body.mode,
        perspective=body.perspective,
        focus=body.focus,
        contract_type=body.contract_type,
    )
    await enqueue_review(request.app, review.id)
    await session.refresh(review)
    return await svc.render_review(session, review)


@router.post(
    "/reviews/{review_id}/findings/{finding_id}/undo",
    response_model=ReviewDetailOut,
    operation_id="undoFindingDecision",
)
async def undo_finding_decision(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    finding_id: uuid.UUID,
    user: UserDep,
    session: SessionDep,
) -> ReviewDetailOut:
    """Revert the finding's latest decision (#404); stored and logged, works after a reload.

    409 `nothing_to_undo` when no decision on this finding is left to revert."""
    await require_role(session, notebook_id, user, Role.editor)
    try:
        review = await svc.undo_finding(session, notebook_id, review_id, finding_id, user.id)
    except svc.FindingNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "finding_not_found") from None
    except WorkspaceError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    await session.refresh(review)
    return await svc.render_review(session, review)


@router.get("/reviews", response_model=ReviewList, operation_id="listReviews")
async def list_reviews(
    notebook_id: uuid.UUID,
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> ReviewList:
    await require_role(session, notebook_id, user, Role.viewer)
    return ReviewList(items=await svc.list_reviews(session, notebook_id, limit))


@router.get("/reviews/{review_id}", response_model=ReviewDetailOut, operation_id="getReview")
async def get_review(
    notebook_id: uuid.UUID, review_id: uuid.UUID, user: UserDep, session: SessionDep
) -> ReviewDetailOut:
    await require_role(session, notebook_id, user, Role.viewer)
    review = await session.get(ContractReview, review_id)
    if review is None or review.notebook_id != notebook_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "review_not_found")
    return await svc.render_review(session, review)


@router.patch(
    "/reviews/{review_id}/findings/{finding_id}",
    response_model=ReviewDetailOut,
    operation_id="decideFinding",
)
async def decide_finding(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    finding_id: uuid.UUID,
    body: FindingPatch,
    user: UserDep,
    session: SessionDep,
) -> ReviewDetailOut:
    """Accept, dismiss, edit, defer or flag a finding, or reopen it; keep a note on it."""
    await require_role(session, notebook_id, user, Role.editor)
    try:
        review = await svc.decide_finding(
            session, notebook_id, review_id, finding_id, body, user.id
        )
    except svc.FindingNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "finding_not_found") from None
    except WorkspaceError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from None
    await session.refresh(review)
    return await svc.render_review(session, review)
