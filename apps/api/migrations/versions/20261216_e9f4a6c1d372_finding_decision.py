"""clause_finding.decision / note / decided_at: the user's call on each finding (#273)

Revision ID: e9f4a6c1d372
Revises: d8e3f5b0c261
Create Date: 2026-12-16 02:00:00

Forward-only expand step: nullable columns; existing findings are simply undecided ("open").
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e9f4a6c1d372"
down_revision: str | Sequence[str] | None = "d8e3f5b0c261"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("clause_finding", sa.Column("decision", sa.String(16), nullable=True))
    op.add_column("clause_finding", sa.Column("note", sa.Text(), nullable=True))
    op.add_column(
        "clause_finding", sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("clause_finding", "decided_at")
    op.drop_column("clause_finding", "note")
    op.drop_column("clause_finding", "decision")
