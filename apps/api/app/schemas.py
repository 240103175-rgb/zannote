"""Pydantic request/response models. These generate `docs/specs/openapi.yaml`."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl

from app.models import AnswerStatus, Plan, Role, SourceKind, SourceStatus


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ErrorOut(BaseModel):
    code: str
    message: str


class UserOut(_Out):
    id: uuid.UUID
    email: str
    display_name: str
    locale: str
    plan: Plan = Plan.free


class SessionOut(BaseModel):
    token: str
    user: UserOut


class DevLoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=320, pattern=r"^[^@\s]+@[^@\s]+$")
    display_name: str = Field(default="Dev User", max_length=200)


class NotebookIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class NotebookOut(_Out):
    id: uuid.UUID
    title: str
    role: Role
    source_count: int = 0
    created_at: datetime


class NotebookList(BaseModel):
    items: list[NotebookOut]


class ShareLinkIn(BaseModel):
    role: Literal[Role.viewer, Role.editor] = Role.viewer


class ShareLinkOut(_Out):
    token: str
    role: Role
    url: str


class SourceUrlIn(BaseModel):
    kind: Literal[SourceKind.adilet, SourceKind.url]
    url: HttpUrl


class SourceTextIn(BaseModel):
    title: str = Field(min_length=1, max_length=500)
    text: str = Field(min_length=20, max_length=2_000_000)


class SourceOut(_Out):
    id: uuid.UUID
    kind: SourceKind
    title: str
    uri: str | None
    status: SourceStatus
    chunk_count: int
    error: str | None
    created_at: datetime


class SourceList(BaseModel):
    items: list[SourceOut]


class ChunkOut(_Out):
    id: uuid.UUID
    source_id: uuid.UUID
    path: str
    text: str
    char_start: int
    char_end: int


class QuestionIn(BaseModel):
    text: str = Field(min_length=3, max_length=2000)


class CitationOut(BaseModel):
    chunk_id: uuid.UUID
    source_id: uuid.UUID
    source_title: str
    path: str
    snippet: str


class SentenceOut(BaseModel):
    text: str
    citations: list[CitationOut]


class AnswerOut(BaseModel):
    id: uuid.UUID
    question_id: uuid.UUID
    question: str
    status: AnswerStatus
    sentences: list[SentenceOut]
    latency_ms: int
    public_slug: str | None = None
    created_at: datetime


class AnswerList(BaseModel):
    items: list[AnswerOut]


class PublishOut(BaseModel):
    public_slug: str
    url: str


class CheckoutIn(BaseModel):
    plan: Literal[Plan.pro, Plan.team]
    utm_source: str | None = Field(default=None, max_length=100)


class CheckoutOut(BaseModel):
    checkout_url: str


class UsageOut(BaseModel):
    plan: Plan
    period: str
    questions_used: int
    questions_limit: int
    notebooks_used: int
    notebooks_limit: int


class TelegramLinkOut(BaseModel):
    deep_link: str


class WebhookAck(BaseModel):
    ok: bool = True
    duplicate: bool = False
