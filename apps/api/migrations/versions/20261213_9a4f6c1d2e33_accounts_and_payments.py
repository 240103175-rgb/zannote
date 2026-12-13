"""accounts and payments: email+password login, session revocation, cancel-at-period-end, payments

Revision ID: 9a4f6c1d2e33
Revises: 7c1e2a9d4b10
Create Date: 2026-12-13 05:30:00

Forward-only and additive (expand step): nullable/defaulted columns and one new table.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "9a4f6c1d2e33"
down_revision: str | Sequence[str] | None = "7c1e2a9d4b10"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PLAN = postgresql.ENUM("free", "pro", "team", name="plan", create_type=False)


def upgrade() -> None:
    op.add_column("app_user", sa.Column("password_hash", sa.String(length=255), nullable=True))
    op.add_column(
        "app_user",
        sa.Column("token_version", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column("app_user", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "subscription",
        sa.Column("cancel_at_period_end", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.create_table(
        "payment",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("plan", PLAN, nullable=False),
        sa.Column("amount_kzt", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("provider", sa.String(length=20), nullable=False),
        sa.Column("card_last4", sa.String(length=4), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["app_user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_payment_user_created", "payment", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_payment_user_created", table_name="payment")
    op.drop_table("payment")
    op.drop_column("subscription", "cancel_at_period_end")
    op.drop_column("app_user", "deleted_at")
    op.drop_column("app_user", "token_version")
    op.drop_column("app_user", "password_hash")
