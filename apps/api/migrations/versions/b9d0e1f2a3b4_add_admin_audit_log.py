"""add append-only admin_audit_log table

Revision ID: b9d0e1f2a3b4
Revises: a8c9d0e1f2a3
Create Date: 2026-12-23 18:15:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b9d0e1f2a3b4"
down_revision: str | Sequence[str] | None = "a8c9d0e1f2a3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "admin_audit_log",
        sa.Column(
            "id",
            sa.Uuid(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("admin_identity", sa.String(length=128), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("target_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("result", sa.String(length=32), nullable=False),
        sa.Column("reason_code", sa.String(length=64), nullable=True),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.Column("source_ip", sa.String(length=64), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_admin_audit_log_created_at", "admin_audit_log", ["created_at"], unique=False)
    op.create_index("idx_admin_audit_log_target_user_id", "admin_audit_log", ["target_user_id"], unique=False)
    op.create_index("idx_admin_audit_log_action", "admin_audit_log", ["action"], unique=False)


def downgrade() -> None:
    op.drop_index("idx_admin_audit_log_action", table_name="admin_audit_log")
    op.drop_index("idx_admin_audit_log_target_user_id", table_name="admin_audit_log")
    op.drop_index("idx_admin_audit_log_created_at", table_name="admin_audit_log")
    op.drop_table("admin_audit_log")
