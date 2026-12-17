from __future__ import annotations

import enum
import uuid
from datetime import date, datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy import text as sa_text
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

EMBED_DIM = 768


class Base(DeclarativeBase):
    # fetch server defaults (created_at) via RETURNING so async code never lazy-loads
    __mapper_args__ = {"eager_defaults": True}  # noqa: RUF012


def _uuid() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def _now() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Role(enum.StrEnum):
    owner = "owner"
    editor = "editor"
    viewer = "viewer"


class SourceKind(enum.StrEnum):
    adilet = "adilet"
    pdf = "pdf"
    docx = "docx"
    text = "text"
    url = "url"


class SourceStatus(enum.StrEnum):
    queued = "queued"
    processing = "processing"
    ready = "ready"
    failed = "failed"
    failed_retryable = "failed_retryable"


class AnswerStatus(enum.StrEnum):
    ok = "ok"
    insufficient_context = "insufficient_context"
    llm_unavailable = "llm_unavailable"


class ReviewStatus(enum.StrEnum):
    queued = "queued"
    running = "running"
    done = "done"
    failed = "failed"


class Verdict(enum.StrEnum):
    conflict = "conflict"  # clause contradicts the law or worsens a party's position
    compliant = "compliant"  # clause is consistent with the retrieved norms
    not_covered = "not_covered"  # no norm in the notebook regulates this clause
    unchecked = "unchecked"  # LLM unavailable for this clause; never shown as "OK"


class Plan(enum.StrEnum):
    free = "free"
    pro = "pro"
    team = "team"


class Channel(enum.StrEnum):
    web = "web"
    telegram = "telegram"


def _enum(e: type[enum.Enum], name: str) -> Enum:
    return Enum(e, name=name, values_callable=lambda x: [m.value for m in x])


class AppUser(Base):
    __tablename__ = "app_user"
    id: Mapped[uuid.UUID] = _uuid()
    email: Mapped[str] = mapped_column(String(320), unique=True)
    google_sub: Mapped[str | None] = mapped_column(String(64), unique=True)
    display_name: Mapped[str] = mapped_column(String(200))
    locale: Mapped[str] = mapped_column(String(2), default="ru")
    # interface language from the selector (#323); None = not chosen, the browser decides
    ui_lang: Mapped[str | None] = mapped_column(String(2), nullable=True)
    telegram_chat_id: Mapped[int | None] = mapped_column(BigInteger, unique=True)
    # scrypt hash ("scrypt$n$r$p$salt$hash"); NULL for Google-only accounts
    password_hash: Mapped[str | None] = mapped_column(String(255))
    # bumped on password change / "sign out everywhere": older session tokens stop working
    token_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # browser of the signup, see Visit; no FK: the visit may never have reached us
    visitor_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = _now()


class Visit(Base):
    """First visit of one browser (#284): a random client-made id and UTM tags, nothing personal."""

    __tablename__ = "visit"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    utm_source: Mapped[str | None] = mapped_column(String(64))
    utm_campaign: Mapped[str | None] = mapped_column(String(64))
    utm_content: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = _now()


class Notebook(Base):
    __tablename__ = "notebook"
    id: Mapped[uuid.UUID] = _uuid()
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = _now()
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class NotebookMember(Base):
    __tablename__ = "notebook_member"
    notebook_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("notebook.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    role: Mapped[Role] = mapped_column(_enum(Role, "member_role"))


class ShareLink(Base):
    __tablename__ = "share_link"
    id: Mapped[uuid.UUID] = _uuid()
    notebook_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("notebook.id", ondelete="CASCADE"), index=True
    )
    token: Mapped[str] = mapped_column(String(64), unique=True)
    role: Mapped[Role] = mapped_column(_enum(Role, "member_role"))
    created_at: Mapped[datetime] = _now()
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Source(Base):
    __tablename__ = "source"
    __table_args__ = (UniqueConstraint("notebook_id", "content_sha256"),)
    id: Mapped[uuid.UUID] = _uuid()
    notebook_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("notebook.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[SourceKind] = mapped_column(_enum(SourceKind, "source_kind"))
    uri: Mapped[str | None] = mapped_column(Text)
    title: Mapped[str] = mapped_column(String(500))
    status: Mapped[SourceStatus] = mapped_column(
        _enum(SourceStatus, "source_status"), default=SourceStatus.queued
    )
    content_sha256: Mapped[str] = mapped_column(String(64))
    raw_text: Mapped[str | None] = mapped_column(Text)
    error: Mapped[str | None] = mapped_column(Text)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = _now()


class SourceFile(Base):
    """The uploaded PDF/DOCX as it was (#352), so the studio can show the real document.
    Readable only through the notebook-scoped route; never through a public URL."""

    __tablename__ = "source_file"
    source_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("source.id", ondelete="CASCADE"), primary_key=True
    )
    filename: Mapped[str] = mapped_column(String(300))
    mime: Mapped[str] = mapped_column(String(100))
    size: Mapped[int] = mapped_column(Integer)
    data: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = _now()


class Chunk(Base):
    __tablename__ = "chunk"
    __table_args__ = (
        Index("ix_chunk_source_ord", "source_id", "ord"),
        Index("ix_chunk_tsv", "tsv", postgresql_using="gin"),
        Index(
            "ix_chunk_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )
    id: Mapped[uuid.UUID] = _uuid()
    source_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("source.id", ondelete="CASCADE"))
    notebook_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("notebook.id", ondelete="CASCADE"), index=True
    )
    ord: Mapped[int] = mapped_column(Integer)
    path: Mapped[str] = mapped_column(Text)
    text: Mapped[str] = mapped_column(Text)
    char_start: Mapped[int] = mapped_column(Integer)
    char_end: Mapped[int] = mapped_column(Integer)
    tsv: Mapped[Any] = mapped_column(
        TSVECTOR, Computed("to_tsvector('simple', path || ' ' || text)", persisted=True)
    )
    # NULL while the embedding quota is out: full-text search still finds the chunk and the
    # worker's backfill cron adds the vector later (#238).
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBED_DIM), nullable=True)


class Question(Base):
    __tablename__ = "question"
    id: Mapped[uuid.UUID] = _uuid()
    notebook_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("notebook.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id"))
    text: Mapped[str] = mapped_column(Text)
    lang: Mapped[str] = mapped_column(String(2))
    channel: Mapped[Channel] = mapped_column(_enum(Channel, "channel"), default=Channel.web)
    created_at: Mapped[datetime] = _now()


class Answer(Base):
    __tablename__ = "answer"
    id: Mapped[uuid.UUID] = _uuid()
    question_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("question.id", ondelete="CASCADE"), unique=True
    )
    status: Mapped[AnswerStatus] = mapped_column(_enum(AnswerStatus, "answer_status"))
    sentences: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    model: Mapped[str] = mapped_column(String(100))
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    public_slug: Mapped[str | None] = mapped_column(String(32), unique=True)
    # the model never answered, so the question's unit went back to the monthly limit (#307)
    quota_refunded: Mapped[bool] = mapped_column(default=False, server_default="false")
    created_at: Mapped[datetime] = _now()


class Citation(Base):
    __tablename__ = "citation"
    answer_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("answer.id", ondelete="CASCADE"), primary_key=True
    )
    sentence_idx: Mapped[int] = mapped_column(Integer, primary_key=True)
    chunk_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("chunk.id", ondelete="CASCADE"), primary_key=True
    )
    score: Mapped[float] = mapped_column(Float)


class Subscription(Base):
    __tablename__ = "subscription"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id"), primary_key=True)
    plan: Mapped[Plan] = mapped_column(_enum(Plan, "plan"), default=Plan.free)
    polar_subscription_id: Mapped[str | None] = mapped_column(String(100), unique=True)
    status: Mapped[str] = mapped_column(String(30), default="active")
    current_period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_at_period_end: Mapped[bool] = mapped_column(default=False, server_default="false")
    # Polar's own modified_at of the last applied event: a late, older event must not win.
    polar_modified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Payment(Base):
    """One charge for a plan (fake checkout locally; Polar orders in sandbox/production)."""

    __tablename__ = "payment"
    __table_args__ = (Index("ix_payment_user_created", "user_id", "created_at"),)
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"))
    plan: Mapped[Plan] = mapped_column(_enum(Plan, "plan"))
    amount_kzt: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(30), default="paid")
    provider: Mapped[str] = mapped_column(String(20), default="fake")
    card_last4: Mapped[str | None] = mapped_column(String(4))
    created_at: Mapped[datetime] = _now()


class UsageCounter(Base):
    __tablename__ = "usage_counter"
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id"), primary_key=True)
    period: Mapped[str] = mapped_column(String(6), primary_key=True)
    questions: Mapped[int] = mapped_column(Integer, default=0)
    reviews: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class ContractReview(Base):
    """Clause-by-clause check of one source (the contract) against the notebook's other sources."""

    __tablename__ = "contract_review"
    __table_args__ = (Index("ix_review_notebook_created", "notebook_id", "created_at"),)
    id: Mapped[uuid.UUID] = _uuid()
    notebook_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("notebook.id", ondelete="CASCADE"))
    source_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("source.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id"))
    status: Mapped[ReviewStatus] = mapped_column(
        _enum(ReviewStatus, "review_status"), default=ReviewStatus.queued
    )
    clause_total: Mapped[int] = mapped_column(Integer, default=0)
    clause_done: Mapped[int] = mapped_column(Integer, default=0)
    truncated: Mapped[bool] = mapped_column(default=False)
    model: Mapped[str] = mapped_column(String(100), default="none")
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _now()
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Contract Intelligence Studio (#346): how the review was asked for and what it found out
    mode: Mapped[str] = mapped_column(
        String(16), default="comprehensive", server_default="comprehensive"
    )
    perspective: Mapped[str] = mapped_column(
        String(16), default="neutral", server_default="neutral"
    )
    focus: Mapped[str | None] = mapped_column(Text)
    contract_type: Mapped[str | None] = mapped_column(String(24))
    type_confidence: Mapped[str | None] = mapped_column(String(8))  # high | low
    type_set_by_user: Mapped[bool] = mapped_column(default=False, server_default=sa_text("false"))
    stage: Mapped[str] = mapped_column(String(24), default="queued", server_default="queued")
    # #352 contracts dashboard: the user's own name for it, favourite, archive, trash
    title: Mapped[str | None] = mapped_column(String(300))
    favorite: Mapped[bool] = mapped_column(default=False, server_default=sa_text("false"))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_requested: Mapped[bool] = mapped_column(default=False, server_default=sa_text("false"))


class ClauseFinding(Base):
    __tablename__ = "clause_finding"
    __table_args__ = (UniqueConstraint("review_id", "ord"),)
    id: Mapped[uuid.UUID] = _uuid()
    review_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contract_review.id", ondelete="CASCADE"), index=True
    )
    ord: Mapped[int] = mapped_column(Integer)
    path: Mapped[str] = mapped_column(Text)
    clause_text: Mapped[str] = mapped_column(Text)
    char_start: Mapped[int] = mapped_column(Integer)
    char_end: Mapped[int] = mapped_column(Integer)
    verdict: Mapped[Verdict] = mapped_column(_enum(Verdict, "clause_verdict"))
    # [{"text": ..., "chunk_ids": [...]}] — same validated shape as Answer.sentences
    explanation: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    quote: Mapped[str | None] = mapped_column(Text)
    suggestion: Mapped[str | None] = mapped_column(Text)
    # the user's call (#273): "accepted" (will fix) / "dismissed" (not relevant); NULL = open
    decision: Mapped[str | None] = mapped_column(String(16))
    note: Mapped[str | None] = mapped_column(Text)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # #346: "clause" (a clause of the contract) or "missing" (a provision the contract lacks)
    kind: Mapped[str] = mapped_column(String(16), default="clause", server_default="clause")
    severity: Mapped[str | None] = mapped_column(String(16))
    category: Mapped[str | None] = mapped_column(String(24))
    confidence: Mapped[str | None] = mapped_column(String(8))
    consequences: Mapped[str | None] = mapped_column(Text)
    needs_info: Mapped[str | None] = mapped_column(Text)
    # deterministic arithmetic shown with the finding: [{"key", "expr", "value", "unit", ...}]
    calculations: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, default=list, server_default="[]"
    )
    edited_text: Mapped[str | None] = mapped_column(Text)  # the user's own wording, AI's kept
    reject_reason: Mapped[str | None] = mapped_column(Text)
    bookmarked: Mapped[bool] = mapped_column(default=False, server_default=sa_text("false"))
    # other acceptable wordings the model offered (#352); the main one is `suggestion`
    alternatives: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")


class ReviewComment(Base):
    """A comment on a review: on a finding, on a quoted piece of the contract, or on the whole."""

    __tablename__ = "review_comment"
    __table_args__ = (Index("ix_review_comment_review", "review_id", "created_at"),)
    id: Mapped[uuid.UUID] = _uuid()
    review_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contract_review.id", ondelete="CASCADE")
    )
    finding_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("clause_finding.id", ondelete="CASCADE")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text)
    quote: Mapped[str | None] = mapped_column(Text)
    char_start: Mapped[int | None] = mapped_column(Integer)
    char_end: Mapped[int | None] = mapped_column(Integer)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _now()
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ReviewVersion(Base):
    """A snapshot of the working draft: its text and the decisions that produced it.

    The uploaded contract is never changed; a version is the original plus accepted or edited
    wording. Restoring an old version re-applies its decisions and creates a new version.
    """

    __tablename__ = "review_version"
    __table_args__ = (UniqueConstraint("review_id", "n"),)
    id: Mapped[uuid.UUID] = _uuid()
    review_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contract_review.id", ondelete="CASCADE")
    )
    n: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(
        String(16)
    )  # initial | accept | edit | bulk | manual | restore
    label: Mapped[str] = mapped_column(String(200))
    text: Mapped[str] = mapped_column(Text)
    decisions: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = _now()


class ReviewEvent(Base):
    """Activity history of a review: who decided, edited, commented, restored, and when."""

    __tablename__ = "review_event"
    __table_args__ = (Index("ix_review_event_review", "review_id", "created_at"),)
    id: Mapped[uuid.UUID] = _uuid()
    review_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contract_review.id", ondelete="CASCADE")
    )
    finding_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("clause_finding.id", ondelete="SET NULL")
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL")
    )
    action: Mapped[str] = mapped_column(String(24))
    detail: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = _now()


class SiteSetting(Base):
    """Admin-editable site content and settings (#265): one JSON value per key."""

    __tablename__ = "site_setting"
    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SavedArticle(Base):
    """A law article a user keeps, with their own note (#294).

    `law_title`, `path` and `excerpt` are a snapshot taken from the library at save time, so the
    list still reads well if the law is reloaded; `ord` is the article's position for the link.
    """

    __tablename__ = "saved_article"
    __table_args__ = (
        UniqueConstraint("user_id", "law_slug", "path", name="uq_saved_article_user_law_path"),
        Index("ix_saved_article_user_created", "user_id", "created_at"),
    )
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"))
    law_slug: Mapped[str] = mapped_column(String(60))
    law_title: Mapped[str] = mapped_column(Text)
    path: Mapped[str] = mapped_column(Text)
    ord: Mapped[int] = mapped_column(Integer)
    excerpt: Mapped[str] = mapped_column(Text)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _now()
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class LibraryLaw(Base):
    """Admin overrides of the built-in law catalog, and laws the admin added (#265).

    A built-in slug with a row here takes its title/summary/hidden from the row (NULL = keep the
    built-in value). A new slug is an admin-added law; its library source has `content_sha256`.
    """

    __tablename__ = "library_law"
    slug: Mapped[str] = mapped_column(String(60), primary_key=True)
    title: Mapped[str | None] = mapped_column(Text)
    summary: Mapped[str | None] = mapped_column(Text)
    url: Mapped[str | None] = mapped_column(Text)
    content_sha256: Mapped[str | None] = mapped_column(String(64))
    hidden: Mapped[bool] = mapped_column(default=False, server_default="false")
    created_at: Mapped[datetime] = _now()
    # legal metadata (#356), entered by an admin from the official source; NULL = not known
    official_ref: Mapped[str | None] = mapped_column(Text)
    adopted_on: Mapped[date | None] = mapped_column(Date)
    effective_on: Mapped[date | None] = mapped_column(Date)
    last_amended_on: Mapped[date | None] = mapped_column(Date)
    legal_status: Mapped[str | None] = mapped_column(String(20))
    meta_source_url: Mapped[str | None] = mapped_column(Text)
    meta_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # #407: more official dates and where the admin took them from; NULL = not known
    published_on: Mapped[date | None] = mapped_column(Date)
    repealed_on: Mapped[date | None] = mapped_column(Date)
    meta_provenance: Mapped[str | None] = mapped_column(Text)


class LawVersion(Base):
    """A verified past (or future) text of a law or one article (#407).

    Only an admin enters one, from the official source with its URL; nothing is reconstructed by
    the model. No rows = ZanNote has only the current text and cannot tell which text applied on
    an earlier date. Read at request time from this table, never from adilet."""

    __tablename__ = "law_version"
    __table_args__ = (
        CheckConstraint(
            "effective_to IS NULL OR effective_to >= effective_from", name="law_version_range"
        ),
    )
    id: Mapped[uuid.UUID] = _uuid()
    slug: Mapped[str] = mapped_column(String(60), index=True)
    article_path: Mapped[str | None] = mapped_column(Text)
    label: Mapped[str] = mapped_column(Text)
    effective_from: Mapped[date] = mapped_column(Date)
    effective_to: Mapped[date | None] = mapped_column(Date)
    amended_by: Mapped[str | None] = mapped_column(Text)
    source_url: Mapped[str] = mapped_column(Text)
    provenance: Mapped[str] = mapped_column(Text)
    content: Mapped[str] = mapped_column(Text)
    text_sha256: Mapped[str] = mapped_column(String(64))
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = _now()


class AdminAudit(Base):
    """Who changed what in the admin area (#388): one row per saved change, never deleted.

    `before`/`after` hold only the changed admin settings (law metadata, plans, landing texts),
    never user documents or personal data."""

    __tablename__ = "admin_audit"
    id: Mapped[uuid.UUID] = _uuid()
    at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL"), index=True
    )
    action: Mapped[str] = mapped_column(String(60))
    target: Mapped[str] = mapped_column(String(200))
    before: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    after: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class WebhookEvent(Base):
    __tablename__ = "webhook_event"
    provider: Mapped[str] = mapped_column(String(20), primary_key=True)
    event_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    payload_sha256: Mapped[str] = mapped_column(String(64))
    received_at: Mapped[datetime] = _now()
