"""chunk.embedding nullable: store chunks when the embedding quota is out, backfill later (#238)

Revision ID: b3e8d0f2a611
Revises: 9a4f6c1d2e33
Create Date: 2026-12-15 14:00:00

Forward-only expand step: only relaxes a constraint. Rows with NULL embeddings are skipped by
vector search and found by full-text search until the worker backfills them.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "b3e8d0f2a611"
down_revision: str | Sequence[str] | None = "9a4f6c1d2e33"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column("chunk", "embedding", nullable=True)


def downgrade() -> None:
    op.execute("DELETE FROM chunk WHERE embedding IS NULL")
    op.alter_column("chunk", "embedding", nullable=False)
