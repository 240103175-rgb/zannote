"""answer.quota_refunded: the question's unit was given back because the model never answered (#307)

Revision ID: c5e7a9b1d324
Revises: b4d6f8a0c213
Create Date: 2026-12-17 00:30:00

Forward-only expand step: a boolean with a false default; existing answers were not refunded.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c5e7a9b1d324"
down_revision: str | Sequence[str] | None = "b4d6f8a0c213"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "answer",
        sa.Column("quota_refunded", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("answer", "quota_refunded")
