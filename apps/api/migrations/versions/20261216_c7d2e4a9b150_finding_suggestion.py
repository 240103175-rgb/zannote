"""clause_finding.suggestion: a compliant rewrite of a conflicting clause (#263)

Revision ID: c7d2e4a9b150
Revises: b3e8d0f2a611
Create Date: 2026-12-16 00:30:00

Forward-only expand step: adds a nullable column; old findings simply have no suggestion.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c7d2e4a9b150"
down_revision: str | Sequence[str] | None = "b3e8d0f2a611"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("clause_finding", sa.Column("suggestion", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("clause_finding", "suggestion")
