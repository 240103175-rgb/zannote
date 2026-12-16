"""Pydantic request/response models. These generate `docs/specs/openapi.yaml`."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl

from app.models import AnswerStatus, Plan, ReviewStatus, Role, SourceKind, SourceStatus, Verdict


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ErrorOut(BaseModel):
    code: str
    message: str


EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class UserOut(_Out):
    id: uuid.UUID
    email: str
    display_name: str
    locale: str
    ui_lang: str | None = None
    plan: Plan = Plan.free
    has_password: bool = False
    has_google: bool = False
    telegram_linked: bool = False
    is_admin: bool = False
    created_at: datetime | None = None


class RegisterIn(BaseModel):
    email: str = Field(min_length=5, max_length=320, pattern=EMAIL_PATTERN)
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=200)
    visitor_id: uuid.UUID | None = None


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=128)


class ProfileIn(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=200)
    locale: Literal["ru", "kk"] | None = None
    ui_lang: Literal["ru", "kk", "en"] | None = None


class PasswordChangeIn(BaseModel):
    current_password: str | None = Field(default=None, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class DeleteAccountIn(BaseModel):
    confirm_email: str = Field(min_length=3, max_length=320)


class AuthProvidersOut(BaseModel):
    password: bool = True
    google: bool
    dev_login: bool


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


class TrashedNotebookOut(BaseModel):
    """A notebook its owner deleted (#317); restorable until `restore_until`."""

    id: uuid.UUID
    title: str
    deleted_at: datetime
    restore_until: datetime


class TrashList(BaseModel):
    items: list[TrashedNotebookOut]


class ShareLinkIn(BaseModel):
    role: Literal[Role.viewer, Role.editor] = Role.viewer


class ShareLinkOut(_Out):
    token: str
    role: Role
    url: str
    created_at: datetime | None = None


class ShareLinkList(BaseModel):
    items: list[ShareLinkOut]


class MemberOut(BaseModel):
    user_id: uuid.UUID
    email: str
    display_name: str
    role: Role
    is_you: bool = False


class MemberList(BaseModel):
    items: list[MemberOut]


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
    # true when the model never answered and the question was not counted against the limit
    quota_refunded: bool = False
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


class PlanOut(BaseModel):
    plan: Plan
    price_kzt: int
    questions: int
    notebooks: int
    reviews: int


class PlanList(BaseModel):
    items: list[PlanOut]


class FakePaymentIn(BaseModel):
    """Test-mode checkout. The card number never reaches the server: only its last 4 digits."""

    plan: Literal[Plan.pro, Plan.team]
    card_last4: str = Field(pattern=r"^\d{4}$")


class PaymentOut(_Out):
    id: uuid.UUID
    plan: Plan
    amount_kzt: int
    status: str
    provider: str
    card_last4: str | None
    created_at: datetime


class SubscriptionOut(BaseModel):
    plan: Plan
    status: str
    current_period_end: datetime | None = None
    cancel_at_period_end: bool = False
    payment_mode: Literal["fake", "sandbox", "production"]
    # false: the provider is not configured on this server, checkout cannot start (#292)
    payments_ready: bool = True
    payments: list[PaymentOut] = []


class UsageOut(BaseModel):
    plan: Plan
    period: str
    questions_used: int
    questions_limit: int
    notebooks_used: int
    notebooks_limit: int
    reviews_used: int = 0
    reviews_limit: int = 0


class TelegramLinkOut(BaseModel):
    deep_link: str


class WebhookAck(BaseModel):
    ok: bool = True
    duplicate: bool = False


class ReviewIn(BaseModel):
    source_id: uuid.UUID


FindingDecision = Literal["open", "accepted", "dismissed"]
NOTE_MAX = 2000


class FindingPatch(BaseModel):
    """Change the decision and/or the note; a field left out stays as it is, "" clears the note."""

    model_config = ConfigDict(extra="forbid")
    decision: FindingDecision | None = None
    note: str | None = Field(default=None, max_length=NOTE_MAX)


class ReviewOut(BaseModel):
    """Summary of a contract review; `clause_done / clause_total` drives the progress bar."""

    id: uuid.UUID
    source_id: uuid.UUID
    source_title: str
    status: ReviewStatus
    clause_total: int
    clause_done: int
    truncated: bool
    conflicts: int = 0
    compliant: int = 0
    not_covered: int = 0
    unchecked: int = 0
    error: str | None = None
    created_at: datetime
    finished_at: datetime | None = None


class FindingOut(BaseModel):
    id: uuid.UUID
    ord: int
    path: str
    clause_text: str
    char_start: int
    char_end: int
    verdict: Verdict
    quote: str | None = None
    # a compliant rewrite of the clause (conflict findings only); null when there is none
    suggestion: str | None = None
    explanation: list[SentenceOut]
    # the user's call on this finding (#273) and their own note
    decision: FindingDecision = "open"
    note: str | None = None
    decided_at: datetime | None = None


class ReviewDetailOut(ReviewOut):
    findings: list[FindingOut]


class ReviewList(BaseModel):
    items: list[ReviewOut]
