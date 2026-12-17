"""saved_article: law articles a user keeps, with a note (#294)

Revision ID: a3c5d7e9f102
Revises: f1a7b8c2e483
Create Date: 2026-12-16 18:00:00

Forward-only expand step: a new table only.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a3c5d7e9f102"
down_revision: str | Sequence[str] | None = "f1a7b8c2e483"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "saved_article",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("law_slug", sa.String(60), nullable=False),
        sa.Column("law_title", sa.Text(), nullable=False),
        sa.Column("path", sa.Text(), nullable=False),
        sa.Column("ord", sa.Integer(), nullable=False),
        sa.Column("excerpt", sa.Text(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["app_user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "law_slug", "path", name="uq_saved_article_user_law_path"),
    )
    op.create_index("ix_saved_article_user_created", "saved_article", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_saved_article_user_created", table_name="saved_article")
    op.drop_table("saved_article")
