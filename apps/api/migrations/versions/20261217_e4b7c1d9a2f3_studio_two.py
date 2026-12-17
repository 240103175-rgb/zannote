"""Contract studio 2 (#352): original files, dashboard state, cancel, bookmarks, alternatives

Revision ID: e4b7c1d9a2f3
Revises: d8f2a4c6e915
Create Date: 2026-12-17 03:00:00

Forward-only expand step: new nullable columns or columns with server defaults, one new table.
Existing reviews read as not favourite, not archived, not deleted.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision: str = "e4b7c1d9a2f3"
down_revision: str | Sequence[str] | None = "d8f2a4c6e915"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NOW = sa.text("now()")


def upgrade() -> None:
    add = op.add_column
    add("contract_review", sa.Column("title", sa.String(300)))
    add(
        "contract_review",
        sa.Column("favorite", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    add("contract_review", sa.Column("archived_at", sa.DateTime(timezone=True)))
    add("contract_review", sa.Column("deleted_at", sa.DateTime(timezone=True)))
    add(
        "contract_review",
        sa.Column(
            "cancel_requested", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
    )
    add(
        "clause_finding",
        sa.Column("bookmarked", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    add(
        "clause_finding",
        sa.Column("alternatives", pg.JSONB(), nullable=False, server_default="[]"),
    )
    op.create_table(
        "source_file",
        sa.Column(
            "source_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("source.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("filename", sa.String(300), nullable=False),
        sa.Column("mime", sa.String(100), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
    )


def downgrade() -> None:
    op.drop_table("source_file")
    for col in ("alternatives", "bookmarked"):
        op.drop_column("clause_finding", col)
    for col in ("cancel_requested", "deleted_at", "archived_at", "favorite", "title"):
        op.drop_column("contract_review", col)
