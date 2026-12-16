"""Public: the first visit of a browser, for the acquisition funnel (#284)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from app.api.deps import SessionDep
from app.core.ratelimit import enforce
from app.services.funnel import record_visit

router = APIRouter(prefix="/v1", tags=["site"])


class VisitIn(BaseModel):
    visitor_id: uuid.UUID
    utm_source: str | None = Field(default=None, max_length=64)
    utm_campaign: str | None = Field(default=None, max_length=64)
    utm_content: str | None = Field(default=None, max_length=64)


@router.post("/visits", status_code=204, operation_id="recordVisit")
async def record(body: VisitIn, request: Request, session: SessionDep) -> Response:
    """Stores a random browser id and UTM tags. The IP only limits the rate and is not stored."""
    ip = request.client.host if request.client else "-"
    await enforce(request.app.state.redis, f"visit:{ip}", 30)
    await record_visit(
        session,
        body.visitor_id,
        utm_source=body.utm_source,
        utm_campaign=body.utm_campaign,
        utm_content=body.utm_content,
    )
    return Response(status_code=204)
