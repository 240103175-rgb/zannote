"""Admin area API (#265): stats, landing texts, plans and the law library.

Every /v1/admin route needs an account listed in ZN_ADMINS (403 `admin_only` otherwise).
`GET /v1/site/content` is public: the landing page reads the admin's texts from it.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, Field, HttpUrl, model_validator
from sqlalchemy.exc import IntegrityError

from app.api.deps import AdminDep, SessionDep, SettingsDep
from app.api.routes.library import LawMetaOut, LawVersionList, law_meta_out, versions_out
from app.integrations.fetcher import is_adilet
from app.models import Plan
from app.schemas import PlanList, PlanOut
from app.services import admin, admin_ops, funnel, law_versions, library, quota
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
    published_on: date | None = None
    repealed_on: date | None = None
    # where these values were taken from, e.g. "adilet.zan.kz, карточка документа, 17.12.2026"
    meta_provenance: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def consistent(self) -> AdminLawMetaIn:
        """Dates that contradict each other are refused rather than stored (#407)."""
        if self.repealed_on is not None and self.legal_status != "repealed":
            raise ValueError("repealed_on_needs_status_repealed")
        if self.meta_provenance is not None and not self.meta_provenance.strip():
            self.meta_provenance = None
        for earlier, later, code in (
            ("adopted_on", "published_on", "published_before_adopted"),
            ("adopted_on", "effective_on", "effective_before_adopted"),
            ("adopted_on", "last_amended_on", "amended_before_adopted"),
            ("effective_on", "repealed_on", "repealed_before_effective"),
            ("adopted_on", "repealed_on", "repealed_before_adopted"),
        ):
            a, b = getattr(self, earlier), getattr(self, later)
            if a is not None and b is not None and b < a:
                raise ValueError(code)
        return self


class AdminLawVersionIn(BaseModel):
    """A past text checked on the official source; the model never writes one (#407)."""

    article_path: str | None = Field(default=None, max_length=300)
    label: str = Field(min_length=3, max_length=300)
    effective_from: date
    effective_to: date | None = None
    amended_by: str | None = Field(default=None, max_length=300)
    source_url: HttpUrl
    provenance: str = Field(min_length=3, max_length=500)
    content: str = Field(min_length=20, max_length=2_000_000)

    @model_validator(mode="after")
    def valid_range(self) -> AdminLawVersionIn:
        if self.effective_to is not None and self.effective_to < self.effective_from:
            raise ValueError("version_range_reversed")
        return self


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
    before = await admin.get_setting(session, admin.LANDING_KEY)
    await admin.put_setting(session, admin.LANDING_KEY, values, user.id)
    await admin_ops.record(session, user, "landing.update", "landing", before, values)
    return SiteContentOut(landing=values)


@router.put("/v1/admin/plans", response_model=PlanList, operation_id="adminSetPlans")
async def admin_set_plans(body: PlansIn, user: AdminDep, session: SessionDep) -> PlanList:
    saved = await admin.get_setting(session, quota.PLANS_KEY)
    before = dict(saved)
    for p in body.items:
        saved[p.plan.value] = p.model_dump(exclude={"plan"})
    await admin.put_setting(session, quota.PLANS_KEY, saved, user.id)
    await admin_ops.record(session, user, "plans.update", "plans", before, saved)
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
    body: AdminLawIn, request: Request, user: AdminDep, session: SessionDep
) -> AdminLawList:
    url = str(body.url) if body.url else None
    if url and not is_adilet(url):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_an_adilet_url")
    try:
        law, src = await library.add_custom_law(
            session, title=body.title.strip(), summary=body.summary.strip(), url=url, text=body.text
        )
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "law_already_in_library") from exc
    await admin_ops.record(
        session, user, "library.add", law.slug, None, {"title": law.title, "url": url}
    )
    await enqueue_ingest(request.app, src.id)
    session.expire_all()  # ingestion runs in its own session (inline in tests): re-read status
    return await _admin_laws(session)


@router.patch(
    "/v1/admin/library/{slug}", response_model=AdminLawList, operation_id="adminEditLibraryLaw"
)
async def admin_edit_law(
    slug: str, body: AdminLawPatch, user: AdminDep, session: SessionDep
) -> AdminLawList:
    law = await library.find_law(session, slug)
    if law is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    before = {"title": law.title, "summary": law.summary, "hidden": law.hidden}
    changed = body.model_dump(exclude_none=True)
    await library.edit_law(
        session, slug, title=body.title, summary=body.summary, hidden=body.hidden
    )
    await admin_ops.record(
        session, user, "library.edit", slug, {k: before[k] for k in changed}, changed
    )
    return await _admin_laws(session)


@router.put(
    "/v1/admin/library/{slug}/meta", response_model=LawMetaOut, operation_id="adminSetLawMeta"
)
async def admin_set_law_meta(
    slug: str, body: AdminLawMetaIn, user: AdminDep, session: SessionDep
) -> LawMetaOut:
    if await library.find_law(session, slug) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    values = body.model_dump()
    values["meta_source_url"] = str(body.meta_source_url) if body.meta_source_url else None
    if values["meta_source_url"] and not is_adilet(values["meta_source_url"]):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_an_adilet_url")
    before = admin_ops.meta_snapshot(await library.meta_row(session, slug))
    row = await library.set_meta(session, slug, values)
    after = admin_ops.meta_snapshot(row)
    await admin_ops.record(
        session,
        user,
        "law_meta.update",
        slug,
        {k: v for k, v in before.items() if after[k] != v},
        {k: v for k, v in after.items() if before[k] != v},
    )
    return law_meta_out(row)


@router.post(
    "/v1/admin/library/{slug}/versions",
    response_model=LawVersionList,
    status_code=201,
    operation_id="adminAddLawVersion",
)
async def admin_add_law_version(
    slug: str, body: AdminLawVersionIn, user: AdminDep, session: SessionDep
) -> LawVersionList:
    """Record one verified version; overlapping ranges and non-adilet URLs are refused."""
    if await library.find_law(session, slug) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    values = body.model_dump()
    values["source_url"] = str(body.source_url)
    if not is_adilet(values["source_url"]):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_an_adilet_url")
    try:
        row = await law_versions.add_version(session, slug, values, user.id)
    except law_versions.VersionOverlapError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, "version_overlaps") from exc
    summary = {k: values[k] for k in ("article_path", "label", "effective_from", "effective_to")}
    await admin_ops.record(
        session, user, "law_version.add", slug, None, {**summary, "id": str(row.id)}
    )
    return versions_out(await law_versions.list_versions(session, slug))


class AuditEntry(BaseModel):
    id: uuid.UUID
    at: datetime
    actor: str | None
    action: str
    target: str
    before: dict[str, Any] | None
    after: dict[str, Any] | None


class AuditList(BaseModel):
    items: list[AuditEntry]


@router.get("/v1/admin/audit", response_model=AuditList, operation_id="adminAudit")
async def admin_audit(_: AdminDep, session: SessionDep, limit: int = 100) -> AuditList:
    """The last changes made in the admin area, newest first."""
    rows = await admin_ops.audit_log(session, max(1, min(limit, 500)))
    return AuditList(items=[AuditEntry(**r) for r in rows])


class LawCompleteness(BaseModel):
    slug: str
    title: str
    loaded: bool
    fragments: int
    repealed_fragments: int
    amended_fragments: int
    latest_amendment_in_text: date | None
    # official fields still empty: official_ref, adopted_on, effective_on, last_amended_on,
    # meta_source_url, legal_status ("unknown" counts as empty)
    missing: list[str]
    checked_at: datetime | None
    meta: LawMetaOut


class CompletenessOut(BaseModel):
    items: list[LawCompleteness]


@router.get(
    "/v1/admin/library/completeness",
    response_model=CompletenessOut,
    operation_id="adminLibraryCompleteness",
)
async def admin_library_completeness(_: AdminDep, session: SessionDep) -> CompletenessOut:
    rows = await admin_ops.completeness(session)
    return CompletenessOut(
        items=[LawCompleteness(**r, meta=law_meta_out(r.pop("row"))) for r in rows]
    )


class HealthOut(BaseModel):
    """Measured now or counted in the database; `not_measured` names what nothing records."""

    measured_at: datetime
    database: dict[str, float | bool | int]
    redis: dict[str, float | bool]
    reviews_24h: dict[str, int]
    review_seconds_median_24h: float | None
    review_seconds_max_24h: float | None
    documents_24h: dict[str, int]
    answers_24h: dict[str, int]
    answer_ms_p50_24h: int | None
    answer_ms_p95_24h: int | None
    tokens_24h: dict[str, int]
    stored_originals: dict[str, int]
    webhooks_24h: dict[str, int]
    # this API process only, since it started (Prometheus counters)
    process_external_calls: dict[str, float]
    process_circuit_open: dict[str, float]
    not_measured: list[str]


@router.get("/v1/admin/health", response_model=HealthOut, operation_id="adminHealth")
async def admin_health(request: Request, _: AdminDep, session: SessionDep) -> HealthOut:
    return HealthOut(**await admin_ops.health(session, request.app.state.redis))
