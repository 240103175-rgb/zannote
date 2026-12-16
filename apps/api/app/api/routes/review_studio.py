"""Contract Intelligence Studio (#346): decisions in bulk, the working draft, versions,
comments, activity and exports of one review, plus the cross-notebook contracts list.

Every route resolves the review inside the notebook after `require_role`, so a review id from
another notebook is a 404, never a leak. Writes are rate-limited per user.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from sqlalchemy import select

from app.api.deps import SessionDep, SettingsDep, UserDep, require_role
from app.core.ratelimit import enforce
from app.models import AppUser, ContractReview, ReviewComment, ReviewVersion, Role
from app.schemas import (
    BulkDecisionIn,
    CommentIn,
    CommentList,
    CommentOut,
    CommentPatch,
    DraftOut,
    EventList,
    EventOut,
    ReviewDetailOut,
    ReviewList,
    ReviewPatch,
    VersionDetailOut,
    VersionIn,
    VersionList,
    VersionOut,
    VersionRename,
)
from app.services import review as svc
from app.services import review_export as export
from app.services import workspace as ws

router = APIRouter(prefix="/v1/notebooks/{notebook_id}/reviews/{review_id}", tags=["reviews"])
mine = APIRouter(prefix="/v1/reviews", tags=["reviews"])

WORKSPACE_ERRORS = {
    "edited_text_required": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "nothing_to_accept": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "version_not_found": status.HTTP_404_NOT_FOUND,
    "finding_not_found": status.HTTP_404_NOT_FOUND,
    "comment_not_found": status.HTTP_404_NOT_FOUND,
    "not_comment_author": status.HTTP_403_FORBIDDEN,
}


def _http(e: ws.WorkspaceError) -> HTTPException:
    code = str(e)
    return HTTPException(WORKSPACE_ERRORS.get(code, status.HTTP_400_BAD_REQUEST), code)


async def _review(
    session: SessionDep, notebook_id: uuid.UUID, review_id: uuid.UUID
) -> ContractReview:
    review = await session.get(ContractReview, review_id)
    if review is None or review.notebook_id != notebook_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "review_not_found")
    return review


async def _limit(request: Request, user: AppUser, per_minute: int) -> None:
    await enforce(request.app.state.redis, f"studio:{user.id}", per_minute)


@mine.get("", response_model=ReviewList, operation_id="listMyReviews")
async def list_my_reviews(
    user: UserDep, session: SessionDep, limit: Annotated[int, Query(ge=1, le=100)] = 50
) -> ReviewList:
    """Contract reviews from every notebook the user belongs to (the contracts dashboard)."""
    return ReviewList(items=await svc.list_my_reviews(session, user.id, limit))


@router.patch("", response_model=ReviewDetailOut, operation_id="patchReview")
async def patch_review(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    body: ReviewPatch,
    user: UserDep,
    session: SessionDep,
) -> ReviewDetailOut:
    """Correct the contract type the review detected."""
    await require_role(session, notebook_id, user, Role.editor)
    review = await _review(session, notebook_id, review_id)
    old = review.contract_type
    review.contract_type, review.type_confidence, review.type_set_by_user = (
        body.contract_type,
        "high",
        True,
    )
    ws.record(session, review.id, user.id, "type", None, old=old, new=body.contract_type)
    await session.commit()
    await session.refresh(review)
    return await svc.render_review(session, review)


@router.post("/findings/bulk", response_model=ReviewDetailOut, operation_id="decideFindings")
async def decide_findings(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    body: BulkDecisionIn,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
) -> ReviewDetailOut:
    """Apply one decision to many findings at once (one activity entry, one version)."""
    await require_role(session, notebook_id, user, Role.editor)
    await _limit(request, user, settings.rate_limit_per_minute)
    review = await _review(session, notebook_id, review_id)
    try:
        await svc.decide_many(session, review, body.finding_ids, body.decision, user.id)
    except svc.FindingNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "finding_not_found") from None
    await session.refresh(review)
    return await svc.render_review(session, review)


@router.get("/draft", response_model=DraftOut, operation_id="getReviewDraft")
async def get_draft(
    notebook_id: uuid.UUID, review_id: uuid.UUID, user: UserDep, session: SessionDep
) -> DraftOut:
    await require_role(session, notebook_id, user, Role.viewer)
    review = await _review(session, notebook_id, review_id)
    original = await ws.original_text(session, review)
    return DraftOut(original=original, draft=await ws.current_draft(session, review))


def _version_out(v: ReviewVersion) -> VersionOut:
    return VersionOut(
        n=v.n, kind=v.kind, label=v.label, created_at=v.created_at, decisions=len(v.decisions)
    )


@router.get("/versions", response_model=VersionList, operation_id="listReviewVersions")
async def list_versions(
    notebook_id: uuid.UUID, review_id: uuid.UUID, user: UserDep, session: SessionDep
) -> VersionList:
    await require_role(session, notebook_id, user, Role.viewer)
    review = await _review(session, notebook_id, review_id)
    rows = await session.scalars(
        select(ReviewVersion)
        .where(ReviewVersion.review_id == review.id)
        .order_by(ReviewVersion.n.desc())
    )
    return VersionList(items=[_version_out(v) for v in rows])


@router.post(
    "/versions", response_model=VersionOut, status_code=201, operation_id="createReviewVersion"
)
async def create_version(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    body: VersionIn,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
) -> VersionOut:
    """Save the current draft as a named version."""
    await require_role(session, notebook_id, user, Role.editor)
    await _limit(request, user, settings.rate_limit_per_minute)
    review = await _review(session, notebook_id, review_id)
    await ws.ensure_initial_version(session, review)
    v = await ws.add_version(session, review, "manual", body.label.strip(), user.id)
    ws.record(session, review.id, user.id, "version", None, version=v.n)
    await session.commit()
    return _version_out(v)


async def _version(session: SessionDep, review: ContractReview, n: int) -> ReviewVersion:
    v = await session.scalar(
        select(ReviewVersion).where(ReviewVersion.review_id == review.id, ReviewVersion.n == n)
    )
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "version_not_found")
    return v


@router.get("/versions/{n}", response_model=VersionDetailOut, operation_id="getReviewVersion")
async def get_version(
    notebook_id: uuid.UUID, review_id: uuid.UUID, n: int, user: UserDep, session: SessionDep
) -> VersionDetailOut:
    await require_role(session, notebook_id, user, Role.viewer)
    v = await _version(session, await _review(session, notebook_id, review_id), n)
    return VersionDetailOut(**_version_out(v).model_dump(), text=v.text)


@router.patch("/versions/{n}", response_model=VersionOut, operation_id="renameReviewVersion")
async def rename_version(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    n: int,
    body: VersionRename,
    user: UserDep,
    session: SessionDep,
) -> VersionOut:
    await require_role(session, notebook_id, user, Role.editor)
    v = await _version(session, await _review(session, notebook_id, review_id), n)
    v.label = body.label.strip()
    await session.commit()
    return _version_out(v)


@router.post(
    "/versions/{n}/restore", response_model=ReviewDetailOut, operation_id="restoreReviewVersion"
)
async def restore_version(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    n: int,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
) -> ReviewDetailOut:
    """Re-apply that version's decisions; the result is saved as a new version."""
    await require_role(session, notebook_id, user, Role.editor)
    await _limit(request, user, settings.rate_limit_per_minute)
    review = await _review(session, notebook_id, review_id)
    try:
        await ws.restore(session, review, n, user.id)
    except ws.WorkspaceError as e:
        raise _http(e) from None
    await session.refresh(review)
    return await svc.render_review(session, review)


def _comment_out(c: ReviewComment, author: str, me: uuid.UUID) -> CommentOut:
    return CommentOut(
        id=c.id,
        finding_id=c.finding_id,
        author=author,
        mine=c.user_id == me,
        body=c.body,
        quote=c.quote,
        char_start=c.char_start,
        char_end=c.char_end,
        resolved=c.resolved_at is not None,
        created_at=c.created_at,
        updated_at=c.updated_at,
    )


@router.get("/comments", response_model=CommentList, operation_id="listReviewComments")
async def list_comments(
    notebook_id: uuid.UUID, review_id: uuid.UUID, user: UserDep, session: SessionDep
) -> CommentList:
    await require_role(session, notebook_id, user, Role.viewer)
    review = await _review(session, notebook_id, review_id)
    rows = await ws.comments(session, review.id)
    return CommentList(items=[_comment_out(c, name, user.id) for c, name in rows])


@router.post(
    "/comments", response_model=CommentOut, status_code=201, operation_id="addReviewComment"
)
async def add_comment(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    body: CommentIn,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
) -> CommentOut:
    """Comment on the review, on a finding, or on a quoted piece of the contract."""
    await require_role(session, notebook_id, user, Role.viewer)
    await _limit(request, user, settings.rate_limit_per_minute)
    review = await _review(session, notebook_id, review_id)
    try:
        await ws.finding_in_review(session, review.id, body.finding_id)
    except ws.WorkspaceError as e:
        raise _http(e) from None
    c = ReviewComment(
        review_id=review.id,
        finding_id=body.finding_id,
        user_id=user.id,
        body=body.body.strip(),
        quote=body.quote,
        char_start=body.char_start,
        char_end=body.char_end,
    )
    session.add(c)
    await session.flush()
    ws.record(session, review.id, user.id, "comment", body.finding_id)
    await session.commit()
    await session.refresh(c)
    return _comment_out(c, user.display_name, user.id)


@router.patch(
    "/comments/{comment_id}", response_model=CommentOut, operation_id="updateReviewComment"
)
async def update_comment(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    comment_id: uuid.UUID,
    body: CommentPatch,
    user: UserDep,
    session: SessionDep,
) -> CommentOut:
    """Edit or resolve your own comment."""
    await require_role(session, notebook_id, user, Role.viewer)
    review = await _review(session, notebook_id, review_id)
    try:
        c = await ws.own_comment(session, review.id, comment_id, user.id)
    except ws.WorkspaceError as e:
        raise _http(e) from None
    now = datetime.now(UTC)
    if body.body is not None:
        c.body, c.updated_at = body.body.strip(), now
    if body.resolved is not None:
        c.resolved_at = now if body.resolved else None
    await session.commit()
    await session.refresh(c)
    return _comment_out(c, user.display_name, user.id)


@router.delete("/comments/{comment_id}", status_code=204, operation_id="deleteReviewComment")
async def delete_comment(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    comment_id: uuid.UUID,
    user: UserDep,
    session: SessionDep,
) -> Response:
    await require_role(session, notebook_id, user, Role.viewer)
    review = await _review(session, notebook_id, review_id)
    try:
        c = await ws.own_comment(session, review.id, comment_id, user.id)
    except ws.WorkspaceError as e:
        raise _http(e) from None
    await session.delete(c)
    await session.commit()
    return Response(status_code=204)


@router.get("/events", response_model=EventList, operation_id="listReviewEvents")
async def list_events(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> EventList:
    """Who decided, edited, commented or restored what, newest first."""
    await require_role(session, notebook_id, user, Role.viewer)
    review = await _review(session, notebook_id, review_id)
    rows = await ws.events(session, review.id, limit)
    return EventList(
        items=[
            EventOut(
                id=e.id,
                action=e.action,
                finding_id=e.finding_id,
                actor=name,
                detail=e.detail,
                created_at=e.created_at,
            )
            for e, name in rows
        ]
    )


ExportFormat = Literal["docx", "report", "csv"]
EXPORT_RESPONSES: dict[int | str, dict[str, object]] = {
    200: {
        "content": {export.DOCX_MIME: {}, "text/csv": {}},
        "description": "The file to download",
    }
}


@router.get(
    "/export", response_class=Response, responses=EXPORT_RESPONSES, operation_id="exportReview"
)
async def export_review(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
    format: Annotated[ExportFormat, Query()] = "docx",
    version: Annotated[int | None, Query(ge=1)] = None,
) -> Response:
    """docx — the corrected contract (current draft or a version); report — the review report;
    csv — the findings table."""
    await require_role(session, notebook_id, user, Role.viewer)
    await _limit(request, user, max(1, settings.rate_limit_per_minute // 3))
    review = await _review(session, notebook_id, review_id)
    detail = await svc.render_review(session, review)
    if format == "csv":
        data, mime = export.findings_csv(detail), export.CSV_MIME
        fname = export.filename(detail.source_title, "findings", "csv")
    elif format == "report":
        data, mime = export.report_docx(detail), export.DOCX_MIME
        fname = export.filename(detail.source_title, "report", "docx")
    else:
        if version is not None:
            text = (await _version(session, review, version)).text
        else:
            text = await ws.current_draft(session, review)
        data, mime = export.draft_docx(detail.source_title, text), export.DOCX_MIME
        fname = export.filename(detail.source_title, "draft", "docx")
    ws.record(session, review.id, user.id, "export", None, format=format)
    await session.commit()
    ext = fname.rsplit(".", 1)[-1]
    disposition = f"attachment; filename=\"zannote.{ext}\"; filename*=UTF-8''{quote(fname)}"
    return Response(data, media_type=mime, headers={"Content-Disposition": disposition})
