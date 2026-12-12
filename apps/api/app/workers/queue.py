"""Job enqueueing. Ingestion never runs on the HTTP request thread except in `test` env."""

from __future__ import annotations

import uuid

from fastapi import FastAPI

from app.core.config import get_settings


async def enqueue_ingest(app: FastAPI, source_id: uuid.UUID) -> None:
    if get_settings().env == "test":
        from app.db import get_sessionmaker
        from app.integrations.gemini import get_llm
        from app.services.ingestion import ingest_source

        async with get_sessionmaker()() as session:
            await ingest_source(session, get_llm(get_settings()), source_id)
        return
    await app.state.arq.enqueue_job("ingest", str(source_id), _job_id=f"ingest:{source_id}")


async def enqueue_review(app: FastAPI, review_id: uuid.UUID) -> None:
    if get_settings().env == "test":
        from app.db import get_sessionmaker
        from app.integrations.gemini import get_llm
        from app.services.review import run_review

        async with get_sessionmaker()() as session:
            await run_review(session, get_llm(get_settings()), get_settings(), review_id)
        return
    await app.state.arq.enqueue_job("review", str(review_id), _job_id=f"review:{review_id}")
