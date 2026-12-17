"""Admin area API (#265): stats, landing texts, plans and the law library.

Every /v1/admin route needs an account listed in ZN_ADMINS (403 `admin_only` otherwise).
`GET /v1/site/content` is public: the landing page reads the admin's texts from it.
"""

from __future__ import annotations

from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, Field, HttpUrl, model_validator
from sqlalchemy.exc import IntegrityError

from app.api.deps import AdminDep, SessionDep, SettingsDep
from app.api.routes.library import LawMetaOut, law_meta_out
from app.integrations.fetcher import is_adilet
from app.models import Plan
from app.schemas import PlanList, PlanOut
from app.services import admin, funnel, library, quota
from app.workers.queue import enqueue_ingest

router = APIRouter(tags=["admin"])


class SiteContentOut(BaseModel):
    """Admin-edited landing texts; a missing key means "use the default text"."""

    landing: dict[str, str]


class LandingIn(BaseModel):
    values: dict[str, str]


class AdminStatsOut(BaseModel):
    users: int
    users_7d: int
    notebooks: int
    sources: int
    questions: int
    questions_7d: int
    answers: dict[str, int]
    reviews: dict[str, int]
    reviews_7d: int
    paid_subscriptions: dict[str, int]


class FunnelRow(BaseModel):
    source: str
    visits: int
    signups: int
    activated: int
    d7_eligible: int
    d7_returned: int


class FunnelOut(BaseModel):
    items: list[FunnelRow]


class PlanIn(BaseModel):
    plan: Plan
    price_kzt: int = Field(ge=0, le=10_000_000)
    questions: int = Field(ge=0, le=1_000_000)
    notebooks: int = Field(ge=1, le=100_000)
    reviews: int = Field(ge=0, le=1_000_000)


class PlansIn(BaseModel):
    items: list[PlanIn]


class AdminLawOut(BaseModel):
    slug: str
    title: str
    summary: str
    url: str
    custom: bool
    hidden: bool
    status: str
    chunk_count: int


class AdminLawList(BaseModel):
    items: list[AdminLawOut]


class AdminLawIn(BaseModel):
    title: str = Field(min_length=2, max_length=300)
    summary: str = Field(default="", max_length=500)
    url: HttpUrl | None = None
    text: str | None = Field(default=None, min_length=20, max_length=2_000_000)

    @model_validator(mode="after")
    def one_source(self) -> AdminLawIn:
        if (self.url is None) == (self.text is None):
            raise ValueError("give either url or text")
        return self


class AdminLawMetaIn(BaseModel):
    """Every field as checked on the official source; leave a field empty when it is not known."""

    official_ref: str | None = Field(default=None, max_length=300)
    adopted_on: date | None = None
    effective_on: date | None = None
    last_amended_on: date | None = None
    legal_status: Literal["in_force", "repealed", "unknown"] = "unknown"
    meta_source_url: HttpUrl | None = None


class AdminLawPatch(BaseModel):
    title: str | None = Field(default=None, max_length=300)
    summary: str | None = Field(default=None, max_length=500)
    hidden: bool | None = None


@router.get("/v1/site/content", response_model=SiteContentOut, operation_id="getSiteContent")
async def site_content(session: SessionDep) -> SiteContentOut:
    landing = await admin.get_setting(session, admin.LANDING_KEY)
    return SiteContentOut(landing={k: str(v) for k, v in landing.items()})


@router.get("/v1/admin/stats", response_model=AdminStatsOut, operation_id="adminStats")
async def admin_stats(_: AdminDep, session: SessionDep) -> AdminStatsOut:
    data: dict[str, Any] = await admin.stats(session)
    return AdminStatsOut(**data)


@router.get("/v1/admin/funnel", response_model=FunnelOut, operation_id="adminFunnel")
async def admin_funnel(_: AdminDep, session: SessionDep, settings: SettingsDep) -> FunnelOut:
    """Visit -> signup -> activated -> returned after 7 days, per UTM source. Counts only."""
    items = await funnel.funnel(session, settings)
    return FunnelOut(items=[FunnelRow(**row) for row in items])


@router.put("/v1/admin/site/landing", response_model=SiteContentOut, operation_id="adminSetLanding")
async def admin_set_landing(body: LandingIn, user: AdminDep, session: SessionDep) -> SiteContentOut:
    try:
        values = admin.clean_landing(body.values)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
    await admin.put_setting(session, admin.LANDING_KEY, values, user.id)
    return SiteContentOut(landing=values)


@router.put("/v1/admin/plans", response_model=PlanList, operation_id="adminSetPlans")
async def admin_set_plans(body: PlansIn, user: AdminDep, session: SessionDep) -> PlanList:
    saved = await admin.get_setting(session, quota.PLANS_KEY)
    for p in body.items:
        saved[p.plan.value] = p.model_dump(exclude={"plan"})
    await admin.put_setting(session, quota.PLANS_KEY, saved, user.id)
    table = await quota.plan_table(session)
    return PlanList(items=[PlanOut(plan=p, **table[p]) for p in Plan])


async def _admin_laws(session: SessionDep) -> AdminLawList:
    entries = await library.list_library(session, None, include_hidden=True)
    return AdminLawList(
        items=[
            AdminLawOut(
                slug=e.law.slug,
                title=e.law.title,
                summary=e.law.summary,
                url=e.law.url,
                custom=e.law.custom,
                hidden=e.law.hidden,
                status=e.status,
                chunk_count=e.chunk_count,
            )
            for e in entries
        ]
    )


@router.get("/v1/admin/library", response_model=AdminLawList, operation_id="adminListLibrary")
async def admin_list_library(_: AdminDep, session: SessionDep) -> AdminLawList:
    return await _admin_laws(session)


@router.post(
    "/v1/admin/library",
    response_model=AdminLawList,
    status_code=201,
    operation_id="adminAddLibraryLaw",
)
async def admin_add_law(
    body: AdminLawIn, request: Request, _: AdminDep, session: SessionDep
) -> AdminLawList:
    url = str(body.url) if body.url else None
    if url and not is_adilet(url):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_an_adilet_url")
    try:
        _law, src = await library.add_custom_law(
            session, title=body.title.strip(), summary=body.summary.strip(), url=url, text=body.text
        )
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "law_already_in_library") from exc
    await enqueue_ingest(request.app, src.id)
    session.expire_all()  # ingestion runs in its own session (inline in tests): re-read status
    return await _admin_laws(session)


@router.patch(
    "/v1/admin/library/{slug}", response_model=AdminLawList, operation_id="adminEditLibraryLaw"
)
async def admin_edit_law(
    slug: str, body: AdminLawPatch, _: AdminDep, session: SessionDep
) -> AdminLawList:
    if await library.find_law(session, slug) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    await library.edit_law(
        session, slug, title=body.title, summary=body.summary, hidden=body.hidden
    )
    return await _admin_laws(session)


@router.put(
    "/v1/admin/library/{slug}/meta", response_model=LawMetaOut, operation_id="adminSetLawMeta"
)
async def admin_set_law_meta(
    slug: str, body: AdminLawMetaIn, _: AdminDep, session: SessionDep
) -> LawMetaOut:
    if await library.find_law(session, slug) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    values = body.model_dump()
    values["meta_source_url"] = str(body.meta_source_url) if body.meta_source_url else None
    if values["meta_source_url"] and not is_adilet(values["meta_source_url"]):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_an_adilet_url")
    row = await library.set_meta(session, slug, values)
    return law_meta_out(row)
