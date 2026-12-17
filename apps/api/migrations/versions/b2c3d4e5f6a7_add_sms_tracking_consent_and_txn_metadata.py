"""Add sms_tracking consent enum value and SMS metadata columns on transactions.

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-11-30 20:25:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b2c3d4e5f6a7"
down_revision: str | None = "a1b2c3d4e5f6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        with op.get_context().autocommit_block():
            op.execute("ALTER TYPE consent_type ADD VALUE IF NOT EXISTS 'sms_tracking'")

    op.add_column("transactions", sa.Column("parser_version", sa.String(length=32), nullable=True))
    op.add_column("transactions", sa.Column("confidence_score", sa.Numeric(precision=4, scale=3), nullable=True))
    op.add_column("transactions", sa.Column("sms_status", sa.String(length=24), nullable=True))
    op.add_column("transactions", sa.Column("channel", sa.String(length=24), nullable=True))


def downgrade() -> None:
    op.drop_column("transactions", "channel")
    op.drop_column("transactions", "sms_status")
    op.drop_column("transactions", "confidence_score")
    op.drop_column("transactions", "parser_version")
