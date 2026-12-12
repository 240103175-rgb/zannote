"""built-in law library: a system notebook searched by every notebook

Revision ID: 9d2f61c0a7e3
Revises: 7c1e2a9d4b10
Create Date: 2026-12-13 04:30:00

Additive: one defaulted column + a partial index (the library is one or a few rows).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "9d2f61c0a7e3"
down_revision: str | Sequence[str] | None = "7c1e2a9d4b10"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "notebook",
        sa.Column("is_library", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.create_index(
        "ix_notebook_library", "notebook", ["id"], postgresql_where=sa.text("is_library")
    )


def downgrade() -> None:
    op.drop_index("ix_notebook_library", table_name="notebook")
    op.drop_column("notebook", "is_library")
