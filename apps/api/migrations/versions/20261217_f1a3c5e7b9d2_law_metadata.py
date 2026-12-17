"""Legal metadata of library laws (#356): official reference, dates and status, entered by an
admin from the official source and never guessed. NULL means "not known".

Revision ID: f1a3c5e7b9d2
Revises: e4b7c1d9a2f3
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "f1a3c5e7b9d2"
down_revision = "e4b7c1d9a2f3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("library_law", sa.Column("official_ref", sa.Text(), nullable=True))
    op.add_column("library_law", sa.Column("adopted_on", sa.Date(), nullable=True))
    op.add_column("library_law", sa.Column("effective_on", sa.Date(), nullable=True))
    op.add_column("library_law", sa.Column("last_amended_on", sa.Date(), nullable=True))
    op.add_column("library_law", sa.Column("legal_status", sa.String(20), nullable=True))
    op.add_column("library_law", sa.Column("meta_source_url", sa.Text(), nullable=True))
    op.add_column(
        "library_law", sa.Column("meta_checked_at", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    for col in (
        "meta_checked_at",
        "meta_source_url",
        "legal_status",
        "last_amended_on",
        "effective_on",
        "adopted_on",
        "official_ref",
    ):
        op.drop_column("library_law", col)
