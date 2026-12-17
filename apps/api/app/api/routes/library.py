from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError

from app.api.deps import SessionDep, UserDep, require_role
from app.core.config import get_settings
from app.core.ratelimit import enforce
from app.models import LawVersion, LibraryLaw, Role
from app.schemas import SourceOut
from app.services import law_versions, library
from app.services.law_meta import article_meta

router = APIRouter(tags=["library"])


class LibraryLawOut(BaseModel):
    slug: str
    title: str
    summary: str
    url: str
    ready: bool
    chunk_count: int


class LibraryList(BaseModel):
    items: list[LibraryLawOut]


class LibraryAddIn(BaseModel):
    slug: str


@router.get("/v1/library", response_model=LibraryList, operation_id="listLibrary")
async def list_library(session: SessionDep) -> LibraryList:
    """Public catalogue of built-in laws; `ready` laws are added to a notebook instantly."""
    entries = await library.list_library(session, library.seed_slugs(get_settings().library_seed))
    return LibraryList(
        items=[
            LibraryLawOut(
                slug=e.law.slug,
                title=e.law.title,
                summary=e.law.summary,
                url=e.law.url,
                ready=e.ready,
                chunk_count=e.chunk_count,
            )
            for e in entries
        ]
    )


class LawMetaOut(BaseModel):
    """Legal metadata (#356). Dates come from an admin who checked the official source, or from
    the official text's own footnotes; `synced_at` is when the text was loaded into ZanNote and is
    never the law's effective date. NULL / "unknown" means not known — nothing is guessed."""

    official_ref: str | None = None
    adopted_on: date | None = None
    effective_on: date | None = None
    last_amended_on: date | None = None
    legal_status: Literal["in_force", "repealed", "unknown"] = "unknown"
    meta_source_url: str | None = None
    meta_checked_at: datetime | None = None
    published_on: date | None = None
    repealed_on: date | None = None
    meta_provenance: str | None = None
    # the latest amendment date named in the text's footnotes ("Сноска. … от 04.07.2018 …")
    amended_in_text_on: date | None = None
    repealed_articles: int = 0
    synced_at: datetime | None = None
    # verified past versions stored for this law (#407); 0 = only the current text is known
    versions: int = 0


def law_meta_out(row: LibraryLaw | None, **extra: object) -> LawMetaOut:
    base: dict[str, object] = {}
    if row is not None:
        base = {
            k: getattr(row, k)
            for k in (
                "official_ref",
                "adopted_on",
                "effective_on",
                "last_amended_on",
                "meta_source_url",
                "meta_checked_at",
                "published_on",
                "repealed_on",
                "meta_provenance",
            )
        }
        base["legal_status"] = row.legal_status or "unknown"
    return LawMetaOut.model_validate({**base, **extra})


class LawArticleOut(BaseModel):
    ord: int
    path: str
    text: str
    repealed: bool = False
    amended_on: date | None = None


class LawTextOut(BaseModel):
    slug: str
    title: str
    summary: str
    url: str
    loaded_at: datetime | None
    meta: LawMetaOut
    articles: list[LawArticleOut]


class LibraryHitOut(BaseModel):
    slug: str
    law_title: str
    ord: int
    path: str
    # matched words are wrapped in «‹ and ›»; the client renders them as highlights
    snippet: str


class LibrarySearchOut(BaseModel):
    items: list[LibraryHitOut]


@router.get("/v1/library/search", response_model=LibrarySearchOut, operation_id="searchLibrary")
async def search_library(
    request: Request,
    session: SessionDep,
    q: str = Query(min_length=1, max_length=200),
    slug: str | None = Query(default=None, max_length=60),
) -> LibrarySearchOut:
    """Search the built-in laws by article number or words; public, no AI involved (#270)."""
    ip = request.client.host if request.client else "-"
    await enforce(request.app.state.redis, f"libsearch:{ip}", 120)
    hits = await library.search_library(session, q.strip(), slug)
    return LibrarySearchOut(
        items=[
            LibraryHitOut(
                slug=h.law.slug, law_title=h.law.title, ord=h.ord, path=h.path, snippet=h.snippet
            )
            for h in hits
        ]
    )


@router.get("/v1/library/{slug}/text", response_model=LawTextOut, operation_id="getLibraryLaw")
async def get_library_law(slug: str, session: SessionDep) -> LawTextOut:
    """The full text of a built-in law, article by article, from our own DB (#270)."""
    lt = await library.law_text(session, slug)
    if lt is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    articles = []
    for c in lt.articles:
        m = article_meta(c.text, c.path)
        articles.append(
            LawArticleOut(
                ord=c.ord, path=c.path, text=c.text, repealed=m.repealed, amended_on=m.amended_on
            )
        )
    amended = [a.amended_on for a in articles if a.amended_on]
    meta = law_meta_out(
        await library.meta_row(session, slug),
        amended_in_text_on=max(amended) if amended else None,
        repealed_articles=sum(a.repealed for a in articles),
        synced_at=lt.source.created_at,
        versions=len(await law_versions.list_versions(session, slug)),
    )
    return LawTextOut(
        slug=lt.law.slug,
        title=lt.law.title,
        summary=lt.law.summary,
        url=lt.law.url,
        loaded_at=lt.source.created_at,
        meta=meta,
        articles=articles,
    )


class LawVersionOut(BaseModel):
    id: uuid.UUID
    article_path: str | None
    label: str
    effective_from: date
    effective_to: date | None
    amended_by: str | None
    source_url: str
    provenance: str
    content: str


class LawVersionList(BaseModel):
    """`current_text_only` is true when no verified past version is stored: then the analysis
    uses the current text and cannot establish which text applied on an earlier date."""

    items: list[LawVersionOut]
    current_text_only: bool


def versions_out(rows: list[LawVersion]) -> LawVersionList:
    return LawVersionList(
        items=[LawVersionOut.model_validate(r, from_attributes=True) for r in rows],
        current_text_only=not rows,
    )


@router.get(
    "/v1/library/{slug}/versions", response_model=LawVersionList, operation_id="listLawVersions"
)
async def list_law_versions(slug: str, session: SessionDep) -> LawVersionList:
    """Verified past versions of a law, from our own DB (#407); never fetched from adilet."""
    law = await library.find_law(session, slug)
    if law is None or law.hidden:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    return versions_out(await law_versions.list_versions(session, slug))


@router.post(
    "/v1/notebooks/{notebook_id}/sources/library",
    response_model=SourceOut,
    status_code=201,
    operation_id="addLibrarySource",
)
async def add_library_source(
    notebook_id: uuid.UUID, body: LibraryAddIn, user: UserDep, session: SessionDep
) -> SourceOut:
    await require_role(session, notebook_id, user, Role.editor)
    law = await library.find_law(session, body.slug)
    if law is None or law.hidden:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "law_not_found")
    try:
        src = await library.add_to_notebook(session, notebook_id, body.slug)
    except library.LibraryNotReadyError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, "law_not_ready") from exc
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "source_already_in_notebook") from exc
    return SourceOut.model_validate(src)
