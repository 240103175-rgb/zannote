"""library_law: publication/repeal dates and provenance; law_version for verified past texts

Revision ID: c3e5a7b9d1f4
Revises: b2d4f6a8c0e1
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "c3e5a7b9d1f4"
down_revision = "b2d4f6a8c0e1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("library_law", sa.Column("published_on", sa.Date(), nullable=True))
    op.add_column("library_law", sa.Column("repealed_on", sa.Date(), nullable=True))
    op.add_column("library_law", sa.Column("meta_provenance", sa.Text(), nullable=True))
    op.create_table(
        "law_version",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("slug", sa.String(60), nullable=False, index=True),
        sa.Column("article_path", sa.Text(), nullable=True),
        sa.Column("label", sa.Text(), nullable=False),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("effective_to", sa.Date(), nullable=True),
        sa.Column("amended_by", sa.Text(), nullable=True),
        sa.Column("source_url", sa.Text(), nullable=False),
        sa.Column("provenance", sa.Text(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("text_sha256", sa.String(64), nullable=False),
        sa.Column(
            "created_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app_user.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "effective_to IS NULL OR effective_to >= effective_from", name="law_version_range"
        ),
    )


def downgrade() -> None:
    op.drop_table("law_version")
    op.drop_column("library_law", "meta_provenance")
    op.drop_column("library_law", "repealed_on")
    op.drop_column("library_law", "published_on")
