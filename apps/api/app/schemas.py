"""Pydantic request/response models. These generate `docs/specs/openapi.yaml`."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Literal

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
    # where the cited law was taken from (adilet.zan.kz page) when it is known (#346)
    source_uri: str | None = None
    # when this law text was put into ZanNote — never the act's effective date
    source_added_at: datetime | None = None
    # from the official text (#356): a "repealed" stub; the latest date in its footnotes
    repealed: bool = False
    amended_on: date | None = None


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
    # true when older answers exist: ask again with `before` = the last item's id (#367)
    has_more: bool = False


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


ReviewMode = Literal["quick", "comprehensive", "compliance", "negotiation", "custom"]
Perspective = Literal[
    "neutral",
    "employee",
    "employer",
    "customer",
    "provider",
    "tenant",
    "landlord",
    "buyer",
    "seller",
]
ContractType = Literal[
    "employment",
    "service",
    "lease",
    "purchase",
    "supply",
    "loan",
    "nda",
    "partnership",
    "contractor",
    "other",
]


class ReviewIn(BaseModel):
    """What to check and how: mode, whose side, an optional focus and a corrected contract type."""

    model_config = ConfigDict(extra="forbid")
    source_id: uuid.UUID
    mode: ReviewMode = "comprehensive"
    perspective: Perspective = "neutral"
    focus: str | None = Field(default=None, max_length=500)
    contract_type: ContractType | None = None


class ReviewPatch(BaseModel):
    """Correct the detected contract type, rename the review, star or archive it (#352).
    A field left out stays as it is; `title: ""` goes back to the document's own title."""

    model_config = ConfigDict(extra="forbid")
    contract_type: ContractType | None = None
    title: str | None = Field(default=None, max_length=300)
    favorite: bool | None = None
    archived: bool | None = None


FindingDecision = Literal["open", "accepted", "dismissed", "edited", "deferred", "verify"]
NOTE_MAX = 2000
EDIT_MAX = 4000


class FindingPatch(BaseModel):
    """Change the decision and/or the note; a field left out stays as it is, "" clears the note.

    "edited" needs `edited_text` (in this request or saved before); `reject_reason` is optional.
    """

    model_config = ConfigDict(extra="forbid")
    decision: FindingDecision | None = None
    note: str | None = Field(default=None, max_length=NOTE_MAX)
    edited_text: str | None = Field(default=None, max_length=EDIT_MAX)
    reject_reason: str | None = Field(default=None, max_length=NOTE_MAX)
    bookmarked: bool | None = None


class BulkDecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    finding_ids: list[uuid.UUID] = Field(min_length=1, max_length=500)
    decision: Literal["open", "accepted", "dismissed", "deferred", "verify"]


class CalculationOut(BaseModel):
    """Deterministic arithmetic behind a finding: computed by code, never by the model."""

    key: str
    expr: str
    value: float
    unit: str | None = None
    limit: float | None = None
    limit_kind: str | None = None
    diff: float | None = None
    ok: bool | None = None
    phrase: str | None = None
    limit_chunk_id: uuid.UUID | None = None
    limit_path: str | None = None


class ReviewStats(BaseModel):
    """The review's counters, computed once on the server (#364); every screen reads these.

    clause = a numbered clause of the contract; missing = a provision the contract lacks;
    finding = clause findings + missing; issue = a finding that needs a decision (a risk
    severity or a missing provision)."""

    clauses: int
    clauses_checked: int
    clauses_conflict: int
    clauses_compliant: int
    clauses_not_covered: int
    clauses_unchecked: int
    missing: int
    findings: int
    issues: int
    issues_decided: int
    issues_open: int
    critical: int
    # #404: findings whose legal basis is not established (unjudged, or marked "verify")
    unverified: int = 0
    by_severity: dict[str, int]
    by_decision: dict[str, int]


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
    missing: int = 0
    error: str | None = None
    created_at: datetime
    finished_at: datetime | None = None
    mode: ReviewMode = "comprehensive"
    perspective: Perspective = "neutral"
    focus: str | None = None
    contract_type: ContractType | None = None
    type_confidence: Literal["high", "low"] | None = None
    type_set_by_user: bool = False
    # queued → retrieving → analyzing → missing → done | failed: the real pipeline step
    stage: str = "queued"
    by_severity: dict[str, int] = Field(default_factory=dict)
    by_decision: dict[str, int] = Field(default_factory=dict)
    stats: ReviewStats
    notebook_id: uuid.UUID | None = None
    notebook_title: str | None = None
    # #352: the user's name for the review (null = the document title), dashboard state
    title: str | None = None
    favorite: bool = False
    archived: bool = False
    deleted_at: datetime | None = None
    cancel_requested: bool = False
    source_kind: str | None = None
    has_file: bool = False
    language: Literal["ru", "kk", "mixed"] | None = None
    # #398: dates the contract states about itself (detail view only; null = not written)
    signed_on: date | None = None
    starts_on: date | None = None
    prompt_tokens: int = 0
    completion_tokens: int = 0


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
    # #346 legal reasoning; "missing" = a provision the contract lacks (clause_text is empty)
    kind: Literal["clause", "missing"] = "clause"
    severity: str | None = None
    category: str | None = None
    confidence: str | None = None
    consequences: str | None = None
    needs_info: str | None = None
    calculations: list[CalculationOut] = Field(default_factory=list)
    edited_text: str | None = None
    reject_reason: str | None = None
    bookmarked: bool = False
    alternatives: list[str] = Field(default_factory=list)


class ReviewDetailOut(ReviewOut):
    findings: list[FindingOut]


class ReviewList(BaseModel):
    items: list[ReviewOut]


class VersionOut(BaseModel):
    n: int
    kind: str
    label: str
    created_at: datetime
    decisions: int


class VersionDetailOut(VersionOut):
    text: str


class VersionList(BaseModel):
    items: list[VersionOut]


class VersionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(default="", max_length=200)


class VersionRename(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(max_length=200)


class DraftOut(BaseModel):
    """The working draft: the original text with accepted and edited wording applied."""

    original: str
    draft: str


COMMENT_MAX = 4000


class CommentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: str = Field(min_length=1, max_length=COMMENT_MAX)
    finding_id: uuid.UUID | None = None
    quote: str | None = Field(default=None, max_length=2000)
    char_start: int | None = Field(default=None, ge=0)
    char_end: int | None = Field(default=None, ge=0)


class CommentPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: str | None = Field(default=None, min_length=1, max_length=COMMENT_MAX)
    resolved: bool | None = None


class CommentOut(BaseModel):
    id: uuid.UUID
    finding_id: uuid.UUID | None
    author: str
    mine: bool
    body: str
    quote: str | None
    char_start: int | None
    char_end: int | None
    resolved: bool
    created_at: datetime
    updated_at: datetime | None


class CommentList(BaseModel):
    items: list[CommentOut]


class EventOut(BaseModel):
    id: uuid.UUID
    action: str
    finding_id: uuid.UUID | None
    actor: str | None
    detail: dict[str, Any]
    created_at: datetime


class EventList(BaseModel):
    items: list[EventOut]


class ReviewStatsOut(BaseModel):
    """Contract analytics from stored reviews only (#352); `days=0` means all time."""

    days: int
    total: int
    done: int
    running: int
    failed: int
    unfinished: int  # done reviews with at least one finding still open
    completion_rate: float | None  # share of actionable findings decided; null = none yet
    by_severity: dict[str, int]
    by_category: dict[str, int]
    by_decision: dict[str, int]
    by_type: dict[str, int]
    per_day: list[tuple[str, int]]
    ai_tokens: int
    reviews_this_month: int
    questions_this_month: int


class CompareChange(BaseModel):
    kind: Literal["amount", "date", "number", "duration", "obligation", "penalty", "termination"]
    before: str | None = None
    after: str | None = None


class CompareClause(BaseModel):
    status: Literal["same", "changed", "added", "removed"]
    left_path: str | None = None
    right_path: str | None = None
    left: str | None = None
    right: str | None = None
    similarity: float
    changes: list[CompareChange] = Field(default_factory=list)
    significant: bool = False


class CompareOut(BaseModel):
    left_title: str
    right_title: str
    clauses: list[CompareClause]
    summary: dict[str, int]


class PreviewRun(BaseModel):
    text: str
    b: bool = False
    i: bool = False
    u: bool = False


class PreviewBlock(BaseModel):
    kind: Literal["heading", "paragraph", "list", "table"]
    level: int = 0
    ordered: bool = False
    runs: list[PreviewRun] = Field(default_factory=list)
    rows: list[list[str]] = Field(default_factory=list)


class DocxPreviewOut(BaseModel):
    """The uploaded DOCX as plain structured blocks (#356); `limits` lists what is not kept."""

    blocks: list[PreviewBlock]
    truncated: bool
    limits: list[str]
