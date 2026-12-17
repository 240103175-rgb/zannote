"""visit + app_user.visitor_id: the acquisition funnel (#284)

Revision ID: f1a7b8c2e483
Revises: e9f4a6c1d372
Create Date: 2026-12-16 16:30:00

Forward-only expand step: a new table and a nullable column; existing accounts have no visit.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f1a7b8c2e483"
down_revision: str | Sequence[str] | None = "e9f4a6c1d372"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "visit",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("utm_source", sa.String(64), nullable=True),
        sa.Column("utm_campaign", sa.String(64), nullable=True),
        sa.Column("utm_content", sa.String(64), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.add_column("app_user", sa.Column("visitor_id", sa.UUID(), nullable=True))


def downgrade() -> None:
    op.drop_column("app_user", "visitor_id")
    op.drop_table("visit")
