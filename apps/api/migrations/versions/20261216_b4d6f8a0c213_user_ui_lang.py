"""app_user.ui_lang: interface language chosen in the selector (#323)

Revision ID: b4d6f8a0c213
Revises: a3c5d7e9f102
Create Date: 2026-12-16 19:00:00

Forward-only expand step: nullable column; NULL means "not chosen yet, use the browser's cookie".
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b4d6f8a0c213"
down_revision: str | Sequence[str] | None = "a3c5d7e9f102"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("app_user", sa.Column("ui_lang", sa.String(2), nullable=True))


def downgrade() -> None:
    op.drop_column("app_user", "ui_lang")
