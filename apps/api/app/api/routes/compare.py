"""Contract comparison (#352): two documents of a notebook, or versions of a review's draft.

A side is `source:<id>` (an uploaded document), `version:<review_id>:<n>` (a saved version
of a review's working draft) or `draft:<review_id>` (the current draft). Both sides must belong
to this notebook; anything else is a 404 so ids from other notebooks leak nothing.
"""

from __future__ import annotations

import asyncio
import uuid
from typing import Annotated, Literal
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from sqlalchemy import select

from app.api.deps import SessionDep, SettingsDep, UserDep, require_role
from app.core.ratelimit import enforce
from app.models import ContractReview, ReviewVersion, Role, Source
from app.schemas import CompareOut
from app.services import compare as svc
from app.services import pdf_export as pdf
from app.services import review_export as export
from app.services import workspace as ws

router = APIRouter(prefix="/v1/notebooks/{notebook_id}", tags=["reviews"])
DISPOSITION = "attachment; filename=\"zannote.docx\"; filename*=UTF-8''"
SIDE = r"^(source:[0-9a-f-]{36}|draft:[0-9a-f-]{36}|version:[0-9a-f-]{36}:\d{1,6})$"


def _not_found() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "compare_side_not_found")


async def _review(session: SessionDep, notebook_id: uuid.UUID, rid: str) -> ContractReview:
    review = await session.get(ContractReview, uuid.UUID(rid))
    if review is None or review.notebook_id != notebook_id:
        raise _not_found()
    return review


async def _title(session: SessionDep, review: ContractReview) -> str:
    title = await session.scalar(select(Source.title).where(Source.id == review.source_id))
    return review.title or title or "—"


async def _side(session: SessionDep, notebook_id: uuid.UUID, spec: str) -> tuple[str, str]:
    kind, _, rest = spec.partition(":")
    if kind == "source":
        src = await session.get(Source, uuid.UUID(rest))
        if src is None or src.notebook_id != notebook_id or not src.raw_text:
            raise _not_found()
        return src.title, src.raw_text
    if kind == "draft":
        review = await _review(session, notebook_id, rest)
        title = f"{await _title(session, review)} · рабочая редакция"
        return title, await ws.current_draft(session, review)
    rid, _, n = rest.partition(":")
    review = await _review(session, notebook_id, rid)
    v = await session.scalar(
        select(ReviewVersion).where(ReviewVersion.review_id == review.id, ReviewVersion.n == int(n))
    )
    if v is None:
        raise _not_found()
    return f"{await _title(session, review)} · версия {v.n}", v.text


Side = Annotated[str, Query(pattern=SIDE)]


@router.get(
    "/compare",
    response_model=CompareOut,
    responses={200: {"content": {export.DOCX_MIME: {}, pdf.PDF_MIME: {}}}},
    operation_id="compareContracts",
)
async def compare_contracts(
    notebook_id: uuid.UUID,
    left: Side,
    right: Side,
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
    format: Annotated[Literal["json", "docx", "pdf"], Query()] = "json",
) -> CompareOut | Response:
    """Clause-aligned differences, with changed amounts, dates, durations and obligations."""
    await require_role(session, notebook_id, user, Role.viewer)
    await enforce(request.app.state.redis, f"studio:{user.id}", settings.rate_limit_per_minute)
    lt, ltext = await _side(session, notebook_id, left)
    rt, rtext = await _side(session, notebook_id, right)
    result = svc.compare(lt, ltext, rt, rtext)
    if format == "json":
        return result
    if format == "pdf":
        data, mime = await asyncio.to_thread(pdf.compare_pdf, result), pdf.PDF_MIME
    else:
        data, mime = export.compare_docx(result), export.DOCX_MIME
    name = export.filename(rt, "compare", format)
    return Response(
        data,
        media_type=mime,
        headers={"Content-Disposition": f"{DISPOSITION}{quote(name)}"},
    )
