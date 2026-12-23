"""add user email_verified_at

Revision ID: a8c9d0e1f2a3
Revises: f6ded8a39889
Create Date: 2026-12-23 10:20:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a8c9d0e1f2a3"
down_revision: str | Sequence[str] | None = "f6ded8a39889"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
    )
    # Backfill existing users so no already-registered account is locked out on upgrade.
    op.execute(
        sa.text(
            "UPDATE users SET email_verified_at = created_at "
            "WHERE email IS NOT NULL AND email_verified_at IS NULL"
        )
    )


def downgrade() -> None:
    op.drop_column("users", "email_verified_at")
