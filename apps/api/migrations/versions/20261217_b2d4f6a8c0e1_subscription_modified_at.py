"""subscription.polar_modified_at: ignore Polar events delivered out of order

Revision ID: b2d4f6a8c0e1
Revises: a7c9e1f3b5d8
"""

import sqlalchemy as sa
from alembic import op

revision = "b2d4f6a8c0e1"
down_revision = "a7c9e1f3b5d8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "subscription",
        sa.Column("polar_modified_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("subscription", "polar_modified_at")
