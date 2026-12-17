"""Contract Intelligence Studio (#346): review settings, richer findings, comments, versions, events

Revision ID: d8f2a4c6e915
Revises: c5e7a9b1d324
Create Date: 2026-12-17 02:00:00

Forward-only expand step. Every new column is nullable or has a server default, so existing
reviews and findings stay valid as they are (old findings read as kind="clause", no severity).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision: str = "d8f2a4c6e915"
down_revision: str | Sequence[str] | None = "c5e7a9b1d324"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID = pg.UUID(as_uuid=True)
NOW = sa.text("now()")


def upgrade() -> None:
    add = op.add_column
    add(
        "contract_review",
        sa.Column("mode", sa.String(16), nullable=False, server_default="comprehensive"),
    )
    add(
        "contract_review",
        sa.Column("perspective", sa.String(16), nullable=False, server_default="neutral"),
    )
    add("contract_review", sa.Column("focus", sa.Text()))
    add("contract_review", sa.Column("contract_type", sa.String(24)))
    add("contract_review", sa.Column("type_confidence", sa.String(8)))
    add(
        "contract_review",
        sa.Column("type_set_by_user", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    add(
        "contract_review",
        sa.Column("stage", sa.String(24), nullable=False, server_default="queued"),
    )
    # finished reviews from before the studio are simply done
    op.execute("UPDATE contract_review SET stage = 'done' WHERE status = 'done'")

    add("clause_finding", sa.Column("kind", sa.String(16), nullable=False, server_default="clause"))
    for name, typ in (
        ("severity", sa.String(16)),
        ("category", sa.String(24)),
        ("confidence", sa.String(8)),
        ("consequences", sa.Text()),
        ("needs_info", sa.Text()),
        ("edited_text", sa.Text()),
        ("reject_reason", sa.Text()),
    ):
        add("clause_finding", sa.Column(name, typ))
    add(
        "clause_finding", sa.Column("calculations", pg.JSONB(), nullable=False, server_default="[]")
    )

    op.create_table(
        "review_comment",
        sa.Column("id", UUID, primary_key=True),
        sa.Column(
            "review_id",
            UUID,
            sa.ForeignKey("contract_review.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("finding_id", UUID, sa.ForeignKey("clause_finding.id", ondelete="CASCADE")),
        sa.Column(
            "user_id", UUID, sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("quote", sa.Text()),
        sa.Column("char_start", sa.Integer()),
        sa.Column("char_end", sa.Integer()),
        sa.Column("resolved_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_review_comment_review", "review_comment", ["review_id", "created_at"])

    op.create_table(
        "review_version",
        sa.Column("id", UUID, primary_key=True),
        sa.Column(
            "review_id",
            UUID,
            sa.ForeignKey("contract_review.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("n", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("label", sa.String(200), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("decisions", pg.JSONB(), nullable=False, server_default="{}"),
        sa.Column("user_id", UUID, sa.ForeignKey("app_user.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
        sa.UniqueConstraint("review_id", "n"),
    )

    op.create_table(
        "review_event",
        sa.Column("id", UUID, primary_key=True),
        sa.Column(
            "review_id",
            UUID,
            sa.ForeignKey("contract_review.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("finding_id", UUID, sa.ForeignKey("clause_finding.id", ondelete="SET NULL")),
        sa.Column("user_id", UUID, sa.ForeignKey("app_user.id", ondelete="SET NULL")),
        sa.Column("action", sa.String(24), nullable=False),
        sa.Column("detail", pg.JSONB(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
    )
    op.create_index("ix_review_event_review", "review_event", ["review_id", "created_at"])


def downgrade() -> None:
    op.drop_table("review_event")
    op.drop_table("review_version")
    op.drop_table("review_comment")
    for name in (
        "calculations",
        "reject_reason",
        "edited_text",
        "needs_info",
        "consequences",
        "confidence",
        "category",
        "severity",
        "kind",
    ):
        op.drop_column("clause_finding", name)
    for name in (
        "stage",
        "type_set_by_user",
        "type_confidence",
        "contract_type",
        "focus",
        "perspective",
        "mode",
    ):
        op.drop_column("contract_review", name)
