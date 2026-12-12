"""contract review: clause-by-clause check of a contract against the notebook's law sources

Revision ID: 7c1e2a9d4b10
Revises: 3542b5038008
Create Date: 2026-12-12 02:10:00

Forward-only and additive (expand step): new tables, new enum types, one defaulted column.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "7c1e2a9d4b10"
down_revision: str | Sequence[str] | None = "3542b5038008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REVIEW_STATUS = postgresql.ENUM("queued", "running", "done", "failed", name="review_status")
VERDICT = postgresql.ENUM(
    "conflict", "compliant", "not_covered", "unchecked", name="clause_verdict"
)


def upgrade() -> None:
    op.add_column(
        "usage_counter",
        sa.Column("reviews", sa.Integer(), server_default="0", nullable=False),
    )
    op.create_table(
        "contract_review",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("notebook_id", sa.UUID(), nullable=False),
        sa.Column("source_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("status", REVIEW_STATUS, nullable=False),
        sa.Column("clause_total", sa.Integer(), nullable=False),
        sa.Column("clause_done", sa.Integer(), nullable=False),
        sa.Column("truncated", sa.Boolean(), nullable=False),
        sa.Column("model", sa.String(length=100), nullable=False),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False),
        sa.Column("completion_tokens", sa.Integer(), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["notebook_id"], ["notebook.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_id"], ["source.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["app_user.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_review_notebook_created", "contract_review", ["notebook_id", "created_at"])
    op.create_table(
        "clause_finding",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("review_id", sa.UUID(), nullable=False),
        sa.Column("ord", sa.Integer(), nullable=False),
        sa.Column("path", sa.Text(), nullable=False),
        sa.Column("clause_text", sa.Text(), nullable=False),
        sa.Column("char_start", sa.Integer(), nullable=False),
        sa.Column("char_end", sa.Integer(), nullable=False),
        sa.Column("verdict", VERDICT, nullable=False),
        sa.Column("explanation", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("quote", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["review_id"], ["contract_review.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("review_id", "ord"),
    )
    op.create_index("ix_clause_finding_review_id", "clause_finding", ["review_id"])


def downgrade() -> None:
    op.drop_index("ix_clause_finding_review_id", table_name="clause_finding")
    op.drop_table("clause_finding")
    op.drop_index("ix_review_notebook_created", table_name="contract_review")
    op.drop_table("contract_review")
    VERDICT.drop(op.get_bind(), checkfirst=True)
    REVIEW_STATUS.drop(op.get_bind(), checkfirst=True)
    op.drop_column("usage_counter", "reviews")
