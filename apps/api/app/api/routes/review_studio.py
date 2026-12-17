"""Contract Intelligence Studio (#346): decisions in bulk, the working draft, versions,
comments, activity and exports of one review, plus the cross-notebook contracts list.

Every route resolves the review inside the notebook after `require_role`, so a review id from
another notebook is a 404, never a leak. Writes are rate-limited per user.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from sqlalchemy import select

from app.api.deps import SessionDep, SettingsDep, UserDep, require_role
from app.core.ratelimit import enforce
from app.models import (
    AppUser,
    ContractReview,
    ReviewComment,
    ReviewVersion,
    Role,
    Source,
    SourceFile,
)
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
    ReviewOut,
    ReviewPatch,
    ReviewStatsOut,
    VersionDetailOut,
    VersionIn,
    VersionList,
    VersionOut,
    VersionRename,
)
from app.services import contract_stats
from app.services import pdf_export as pdf
from app.services import review as svc
from app.services import review_export as export
from app.services import workspace as ws
from app.workers.queue import enqueue_review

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


ReviewView = Literal["active", "favorites", "archived", "trash"]


@mine.get("", response_model=ReviewList, operation_id="listMyReviews")
async def list_my_reviews(
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    view: Annotated[ReviewView, Query()] = "active",
    q: Annotated[str | None, Query(max_length=200)] = None,
    contract_type: Annotated[str | None, Query(max_length=24)] = None,
) -> ReviewList:
    """Contract reviews from every notebook the user belongs to (the contracts dashboard)."""
    return ReviewList(
        items=await svc.list_my_reviews(
            session, user.id, limit, view=view, q=q, contract_type=contract_type
        )
    )


@mine.get("/stats", response_model=ReviewStatsOut, operation_id="getReviewStats")
async def review_stats(
    user: UserDep, session: SessionDep, days: Annotated[int, Query(ge=0, le=3650)] = 30
) -> ReviewStatsOut:
    """Analytics of the user's own reviews, counted from stored findings; days=0 is all time."""
    return await contract_stats.stats(session, user.id, days)


@router.patch("", response_model=ReviewDetailOut, operation_id="patchReview")
async def patch_review(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    body: ReviewPatch,
    user: UserDep,
    session: SessionDep,
) -> ReviewDetailOut:
    """Correct the contract type, rename, star or archive the review."""
    await require_role(session, notebook_id, user, Role.editor)
    review = await _review(session, notebook_id, review_id)
    if body.contract_type is not None and body.contract_type != review.contract_type:
        old = review.contract_type
        review.contract_type, review.type_confidence, review.type_set_by_user = (
            body.contract_type,
            "high",
            True,
        )
        ws.record(session, review.id, user.id, "type", None, old=old, new=body.contract_type)
    if body.title is not None:
        review.title = body.title.strip() or None
        ws.record(session, review.id, user.id, "rename", None, new=review.title)
    if body.favorite is not None:
        review.favorite = body.favorite
    if body.archived is not None:
        review.archived_at = datetime.now(UTC) if body.archived else None
        ws.record(session, review.id, user.id, "archive", None, new=body.archived)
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


async def _report_extras(
    session: SessionDep, review: ContractReview, include: list[ReportPart] | None
) -> export.ReportExtras:
    inc = frozenset(include or export.REPORT_PARTS)
    comments = [
        (name, c.quote[:80] if c.quote else "", c.body)
        for c, name in await ws.comments(session, review.id)
        if "comments" in inc
    ]
    history = [
        (e.created_at.strftime("%Y-%m-%d %H:%M"), name or "—", e.action)
        for e, name in await ws.events(session, review.id, 200)
        if "history" in inc
    ]
    return export.ReportExtras(inc, comments, history)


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
    if body.resolved is not None and body.resolved != (c.resolved_at is not None):
        c.resolved_at = now if body.resolved else None
        # #404: resolving or reopening a comment is part of the review's history
        ws.record(session, review.id, user.id, "comment_resolved", c.finding_id, new=body.resolved)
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


@router.post("/cancel", response_model=ReviewOut, operation_id="cancelReview")
async def cancel_review(
    notebook_id: uuid.UUID, review_id: uuid.UUID, user: UserDep, session: SessionDep
) -> ReviewOut:
    """Stop a queued or running review; what it stored so far stays, the quota unit returns."""
    await require_role(session, notebook_id, user, Role.editor)
    review = await _review(session, notebook_id, review_id)
    await svc.cancel_review(session, review)
    ws.record(session, review.id, user.id, "cancel", None)
    await session.commit()
    await session.refresh(review)
    return await svc.render_review(session, review)


@router.post(
    "/reanalyze", response_model=ReviewOut, status_code=202, operation_id="reanalyzeReview"
)
async def reanalyze(
    notebook_id: uuid.UUID,
    review_id: uuid.UUID,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
) -> ReviewOut:
    """Run the same contract again with the same mode, side and focus (a new review)."""
    await require_role(session, notebook_id, user, Role.editor)
    await enforce(
        request.app.state.redis, f"review:{user.id}", max(1, settings.rate_limit_per_minute // 6)
    )
    old = await _review(session, notebook_id, review_id)
    new = await svc.start_review(
        session,
        notebook_id=notebook_id,
        user_id=user.id,
        source_id=old.source_id,
        mode=old.mode,
        perspective=old.perspective,
        focus=old.focus,
        contract_type=old.contract_type if old.type_set_by_user else None,
    )
    await enqueue_review(request.app, new.id)
    return await svc.render_review(session, new)


@router.delete("", status_code=204, operation_id="deleteReview")
async def delete_review(
    notebook_id: uuid.UUID, review_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    """Move the review to the trash; the contract file and the notebook stay."""
    await require_role(session, notebook_id, user, Role.editor)
    review = await _review(session, notebook_id, review_id)
    review.deleted_at = datetime.now(UTC)
    ws.record(session, review.id, user.id, "delete", None)
    await session.commit()
    return Response(status_code=204)


@router.post("/restore", response_model=ReviewOut, operation_id="restoreReview")
async def restore_review(
    notebook_id: uuid.UUID, review_id: uuid.UUID, user: UserDep, session: SessionDep
) -> ReviewOut:
    await require_role(session, notebook_id, user, Role.editor)
    review = await _review(session, notebook_id, review_id)
    review.deleted_at = None
    ws.record(session, review.id, user.id, "restore_review", None)
    await session.commit()
    await session.refresh(review)
    return await svc.render_review(session, review)


ExportFormat = Literal["docx", "report", "csv", "xlsx", "pdf", "report_pdf", "original_pdf"]
ReportPart = Literal["summary", "findings", "suggestions", "citations", "comments", "history"]
EXPORT_RESPONSES: dict[int | str, dict[str, object]] = {
    200: {
        "content": {
            export.DOCX_MIME: {},
            "text/csv": {},
            export.XLSX_MIME: {},
            pdf.PDF_MIME: {},
        },
        "description": "The file to download",
    }
}


async def _draft_text(session: SessionDep, review: ContractReview, version: int | None) -> str:
    if version is not None:
        return (await _version(session, review, version)).text
    return await ws.current_draft(session, review)


async def _export_file(
    session: SessionDep,
    review: ContractReview,
    detail: ReviewDetailOut,
    format: str,
    version: int | None,
    include: list[ReportPart] | None,
) -> tuple[bytes, str, str]:
    title = detail.source_title
    if format == "csv":
        return (
            export.findings_csv(detail),
            export.CSV_MIME,
            export.filename(title, "findings", "csv"),
        )
    if format == "xlsx":
        return (
            export.findings_xlsx(detail),
            export.XLSX_MIME,
            export.filename(title, "findings", "xlsx"),
        )
    if format in ("report", "report_pdf"):
        extras = await _report_extras(session, review, include)
        if format == "report_pdf":
            data = await asyncio.to_thread(pdf.report_pdf, detail, extras)
            return data, pdf.PDF_MIME, export.filename(title, "report", "pdf")
        return (
            export.report_docx(detail, extras),
            export.DOCX_MIME,
            export.filename(title, "report", "docx"),
        )
    if format == "original_pdf":
        return await _original_pdf(session, review, title)
    text = await _draft_text(session, review, version)
    if format == "pdf":
        data = await asyncio.to_thread(pdf.text_pdf, title, text)
        return data, pdf.PDF_MIME, export.filename(title, "draft", "pdf")
    return export.draft_docx(title, text), export.DOCX_MIME, export.filename(title, "draft", "docx")


async def _original_pdf(
    session: SessionDep, review: ContractReview, title: str
) -> tuple[bytes, str, str]:
    """The uploaded PDF as it is; for a DOCX or pasted text, the extracted text as a PDF."""
    stored = await session.get(SourceFile, review.source_id)
    if stored is not None and stored.mime == pdf.PDF_MIME:
        return stored.data, pdf.PDF_MIME, export.filename(title, "original", "pdf")
    source = await session.get(Source, review.source_id)
    if source is None or not source.raw_text:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "file_not_found")
    data = await asyncio.to_thread(pdf.text_pdf, title, source.raw_text)
    return data, pdf.PDF_MIME, export.filename(title, "original text", "pdf")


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
    include: Annotated[list[ReportPart] | None, Query()] = None,
) -> Response:
    """docx — the corrected contract (current draft or a version), with no comments or
    analysis in it; report — the review report with the parts in `include` (all by default);
    csv / xlsx — the findings table."""
    await require_role(session, notebook_id, user, Role.viewer)
    await _limit(request, user, max(1, settings.rate_limit_per_minute // 3))
    review = await _review(session, notebook_id, review_id)
    detail = await svc.render_review(session, review)
    data, mime, fname = await _export_file(session, review, detail, format, version, include)
    ws.record(session, review.id, user.id, "export", None, format=format)
    await session.commit()
    ext = fname.rsplit(".", 1)[-1]
    disposition = f"attachment; filename=\"zannote.{ext}\"; filename*=UTF-8''{quote(fname)}"
    return Response(data, media_type=mime, headers={"Content-Disposition": disposition})
