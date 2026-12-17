from __future__ import annotations

import asyncio
import hashlib
import uuid
from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Request, Response, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.deps import SessionDep, UserDep, require_role
from app.api.routes.library import LawMetaOut, law_meta_out
from app.core.config import get_settings
from app.core.ratelimit import enforce
from app.integrations.fetcher import is_adilet
from app.models import Chunk, Role, Source, SourceFile, SourceKind, SourceStatus
from app.schemas import (
    ChunkOut,
    DocxPreviewOut,
    PreviewBlock,
    SourceList,
    SourceOut,
    SourceTextIn,
    SourceUrlIn,
)
from app.services import citation_context, docx_preview, law_versions, library
from app.services.ingestion import parse_docx, parse_pdf, sha256_text
from app.services.law_meta import article_meta
from app.workers.queue import enqueue_ingest

router = APIRouter(prefix="/v1/notebooks/{notebook_id}", tags=["sources"])
MAX_UPLOAD = 20 * 1024 * 1024
FILE_MIME = {
    SourceKind.pdf: "application/pdf",
    SourceKind.docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


async def _limit_uploads(request: Request, user: UserDep) -> None:
    """Per-user limits on adding documents (#371), checked before any work is done."""
    settings, redis = get_settings(), request.app.state.redis
    await enforce(redis, f"src:{user.id}", settings.source_limit_per_minute, window_s=60)
    await enforce(redis, f"src-h:{user.id}", settings.source_limit_per_hour, window_s=3600)


async def _create(
    request: Request, session: SessionDep, source: Source, original: SourceFile | None = None
) -> SourceOut:
    session.add(source)
    if original is not None:
        session.add(original)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "source_already_in_notebook") from exc
    await enqueue_ingest(request.app, source.id)
    return SourceOut.model_validate(source)


async def _read(file: UploadFile) -> bytes:
    data = await file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "file_too_large")
    return data


async def _parse(filename: str | None, data: bytes) -> tuple[SourceKind, str]:
    name = (filename or "document").lower()
    if name.endswith(".pdf") or data[:4] == b"%PDF":
        return SourceKind.pdf, await asyncio.to_thread(parse_pdf, data)
    if name.endswith(".docx"):
        return SourceKind.docx, await asyncio.to_thread(parse_docx, data)
    raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "unsupported_file_type")


@router.get("/sources", response_model=SourceList, operation_id="listSources")
async def list_sources(notebook_id: uuid.UUID, user: UserDep, session: SessionDep) -> SourceList:
    await require_role(session, notebook_id, user, Role.viewer)
    rows = await session.scalars(
        select(Source).where(Source.notebook_id == notebook_id).order_by(Source.created_at)
    )
    return SourceList(items=[SourceOut.model_validate(s) for s in rows])


@router.post("/sources/url", response_model=SourceOut, status_code=202, operation_id="addUrlSource")
async def add_url_source(
    notebook_id: uuid.UUID,
    body: SourceUrlIn,
    request: Request,
    user: UserDep,
    session: SessionDep,
) -> SourceOut:
    await _limit_uploads(request, user)
    await require_role(session, notebook_id, user, Role.editor)
    url = str(body.url)
    if body.kind == SourceKind.adilet and not is_adilet(url):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_an_adilet_url")
    source = Source(
        notebook_id=notebook_id,
        kind=body.kind,
        uri=url,
        title=url,
        content_sha256=hashlib.sha256(url.encode()).hexdigest(),
    )
    return await _create(request, session, source)


@router.post(
    "/sources/text", response_model=SourceOut, status_code=202, operation_id="addTextSource"
)
async def add_text_source(
    notebook_id: uuid.UUID,
    body: SourceTextIn,
    request: Request,
    user: UserDep,
    session: SessionDep,
) -> SourceOut:
    await _limit_uploads(request, user)
    await require_role(session, notebook_id, user, Role.editor)
    source = Source(
        notebook_id=notebook_id,
        kind=SourceKind.text,
        title=body.title,
        raw_text=body.text,
        content_sha256=sha256_text(body.text),
    )
    return await _create(request, session, source)


@router.post(
    "/sources/file", response_model=SourceOut, status_code=202, operation_id="uploadSourceFile"
)
async def upload_source_file(
    notebook_id: uuid.UUID,
    request: Request,
    user: UserDep,
    session: SessionDep,
    file: Annotated[UploadFile, File()],
    title: Annotated[str | None, Form(max_length=500)] = None,
) -> SourceOut:
    await _limit_uploads(request, user)
    await require_role(session, notebook_id, user, Role.editor)
    data = await _read(file)
    kind, text = await _parse(file.filename, data)
    if len(text.strip()) < 20:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "no_extractable_text")
    source = Source(
        id=uuid.uuid4(),
        notebook_id=notebook_id,
        kind=kind,
        title=title or file.filename or "Документ",
        raw_text=text,
        content_sha256=sha256_text(text),
    )
    # the file as uploaded (#352): the studio shows the real PDF, exports can give it back
    original = SourceFile(
        source_id=source.id,
        filename=(file.filename or "document")[:300],
        mime=FILE_MIME[kind],
        size=len(data),
        data=data,
    )
    return await _create(request, session, source, original)


@router.post(
    "/sources/{source_id}/retry",
    response_model=SourceOut,
    status_code=202,
    operation_id="retrySource",
)
async def retry_source(
    notebook_id: uuid.UUID,
    source_id: uuid.UUID,
    request: Request,
    user: UserDep,
    session: SessionDep,
) -> SourceOut:
    await _limit_uploads(request, user)
    await require_role(session, notebook_id, user, Role.editor)
    source = await session.get(Source, source_id)
    if source is None or source.notebook_id != notebook_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "source_not_found")
    source.status = SourceStatus.queued
    await session.commit()
    await enqueue_ingest(request.app, source.id)
    return SourceOut.model_validate(source)


@router.delete("/sources/{source_id}", status_code=204, operation_id="deleteSource")
async def delete_source(
    notebook_id: uuid.UUID, source_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    await require_role(session, notebook_id, user, Role.editor)
    source = await session.get(Source, source_id)
    if source is None or source.notebook_id != notebook_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "source_not_found")
    await session.delete(source)
    await session.commit()
    return Response(status_code=204)


@router.get("/chunks/{chunk_id}", response_model=ChunkOut, operation_id="getChunk")
async def get_chunk(
    notebook_id: uuid.UUID, chunk_id: uuid.UUID, user: UserDep, session: SessionDep
) -> ChunkOut:
    await require_role(session, notebook_id, user, Role.viewer)
    chunk = await session.get(Chunk, chunk_id)
    if chunk is None or chunk.notebook_id != notebook_id:  # IDOR guard
        raise HTTPException(status.HTTP_404_NOT_FOUND, "chunk_not_found")
    return ChunkOut.model_validate(chunk)


class ContextFragment(BaseModel):
    id: uuid.UUID
    path: str
    text: str
    cited: bool
    repealed: bool = False
    amended_on: date | None = None


class ContextLaw(BaseModel):
    slug: str
    title: str
    url: str
    meta: LawMetaOut


class ChunkContextOut(BaseModel):
    """The cited fragment inside its whole article, with where the text comes from (#364).
    `added_at` is when it was added to this notebook and `law.meta.synced_at` when the text was
    loaded into ZanNote: neither is the law's effective date (`law.meta.effective_on`)."""

    chunk_id: uuid.UUID
    source_id: uuid.UUID
    source_title: str
    source_uri: str | None
    source_kind: str
    added_at: datetime
    article: str
    fragments: list[ContextFragment]
    law: ContextLaw | None = None


@router.get(
    "/chunks/{chunk_id}/context", response_model=ChunkContextOut, operation_id="getChunkContext"
)
async def get_chunk_context(
    notebook_id: uuid.UUID, chunk_id: uuid.UUID, user: UserDep, session: SessionDep
) -> ChunkContextOut:
    """The article a citation points into, read from this notebook's own stored text."""
    await require_role(session, notebook_id, user, Role.viewer)
    chunk = await session.get(Chunk, chunk_id)
    if chunk is None or chunk.notebook_id != notebook_id:  # IDOR guard
        raise HTTPException(status.HTTP_404_NOT_FOUND, "chunk_not_found")
    source = await session.get(Source, chunk.source_id)
    if source is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "chunk_not_found")
    ctx = await citation_context.article_of(session, chunk)
    fragments = []
    for c in ctx.fragments:
        m = article_meta(c.text, c.path)
        fragments.append(
            ContextFragment(
                id=c.id,
                path=c.path,
                text=c.text,
                cited=c.id == chunk.id,
                repealed=m.repealed,
                amended_on=m.amended_on,
            )
        )
    law = None
    found = await library.law_for_source(session, source)
    if found is not None:
        lw, lib = found
        meta = law_meta_out(
            await library.meta_row(session, lw.slug),
            synced_at=lib.created_at,
            versions=len(await law_versions.list_versions(session, lw.slug)),
        )
        law = ContextLaw(slug=lw.slug, title=lw.title, url=lw.url, meta=meta)
    return ChunkContextOut(
        chunk_id=chunk.id,
        source_id=source.id,
        source_title=source.title,
        source_uri=source.uri,
        source_kind=source.kind.value,
        added_at=source.created_at,
        article=ctx.article,
        fragments=fragments,
        law=law,
    )


@router.get(
    "/sources/{source_id}/file",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}, "description": "The uploaded file"}},
    operation_id="getSourceFile",
)
async def get_source_file(
    notebook_id: uuid.UUID, source_id: uuid.UUID, user: UserDep, session: SessionDep
) -> Response:
    """The original uploaded PDF/DOCX, for notebook members only (never cached publicly)."""
    await require_role(session, notebook_id, user, Role.viewer)
    source = await session.get(Source, source_id)
    stored = await session.get(SourceFile, source_id)
    if source is None or source.notebook_id != notebook_id or stored is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "file_not_found")
    ext = "pdf" if stored.mime == "application/pdf" else "docx"
    return Response(
        stored.data,
        media_type=stored.mime,
        headers={
            "Content-Disposition": f'inline; filename="document.{ext}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


def _norm(text: str) -> str:
    """Same words in the same order; spacing and line breaks may differ between extractions."""
    return " ".join(text.split())


async def _stored(
    session: SessionDep, notebook_id: uuid.UUID, source_id: uuid.UUID
) -> tuple[Source, SourceFile | None]:
    source = await session.get(Source, source_id)
    if source is None or source.notebook_id != notebook_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "source_not_found")
    return source, await session.get(SourceFile, source_id)


@router.put(
    "/sources/{source_id}/file", response_model=SourceOut, operation_id="reuploadSourceFile"
)
async def reupload_source_file(
    notebook_id: uuid.UUID,
    source_id: uuid.UUID,
    request: Request,
    user: UserDep,
    session: SessionDep,
    file: Annotated[UploadFile, File()],
) -> SourceOut:
    """Attach the original file to a document added before originals were stored (#356).

    The file must contain the same text the document already has (spacing aside), so
    the analysis, comments and history stay valid and no other file can be slipped in.
    """
    await _limit_uploads(request, user)
    await require_role(session, notebook_id, user, Role.editor)
    source, stored = await _stored(session, notebook_id, source_id)
    if stored is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "file_exists")
    data = await _read(file)
    kind, text = await _parse(file.filename, data)
    if _norm(text) != _norm(source.raw_text or ""):
        raise HTTPException(status.HTTP_409_CONFLICT, "file_mismatch")
    session.add(
        SourceFile(
            source_id=source.id,
            filename=(file.filename or "document")[:300],
            mime=FILE_MIME[kind],
            size=len(data),
            data=data,
        )
    )
    await session.commit()
    return SourceOut.model_validate(source)


@router.get(
    "/sources/{source_id}/preview", response_model=DocxPreviewOut, operation_id="previewSourceFile"
)
async def preview_source_file(
    notebook_id: uuid.UUID, source_id: uuid.UUID, user: UserDep, session: SessionDep
) -> DocxPreviewOut:
    """The stored DOCX as structured blocks the web app draws itself (no HTML from the file)."""
    await require_role(session, notebook_id, user, Role.viewer)
    _, stored = await _stored(session, notebook_id, source_id)
    if stored is None or stored.mime != FILE_MIME[SourceKind.docx]:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "file_not_found")
    try:
        blocks, truncated = await asyncio.to_thread(docx_preview.preview, stored.data)
    except docx_preview.PreviewTooLargeError as exc:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "file_too_large") from exc
    except Exception as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "preview_failed") from exc
    return DocxPreviewOut(
        blocks=[PreviewBlock.model_validate(b.__dict__) for b in blocks],
        truncated=truncated,
        limits=list(docx_preview.LIMITS),
    )
