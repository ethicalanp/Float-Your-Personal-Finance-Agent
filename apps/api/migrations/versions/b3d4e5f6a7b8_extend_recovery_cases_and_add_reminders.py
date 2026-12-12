"""Extend recovery_cases and add recovery_reminders table.

Revision ID: b3d4e5f6a7b8
Revises: a1b2c3d4e5f6
Create Date: 2026-12-01 13:55:00.000000+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b3d4e5f6a7b8"
down_revision: str | Sequence[str] | None = "a1b2c3d4e5f6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "recovery_cases",
        sa.Column("channel", sa.String(length=64), server_default=sa.text("'UPI'"), nullable=False),
    )
    op.add_column("recovery_cases", sa.Column("bank_name", sa.String(length=128), nullable=True))
    op.add_column("recovery_cases", sa.Column("transaction_reference", sa.String(length=128), nullable=True))
    op.add_column("recovery_cases", sa.Column("beneficiary_masked", sa.String(length=128), nullable=True))
    op.add_column("recovery_cases", sa.Column("ncrp_ack_number", sa.String(length=128), nullable=True))
    op.add_column("recovery_cases", sa.Column("bank_complaint_ref", sa.String(length=128), nullable=True))
    op.add_column("recovery_cases", sa.Column("fir_number", sa.String(length=128), nullable=True))
    op.add_column("recovery_cases", sa.Column("notes_masked", sa.Text(), nullable=True))
    op.add_column(
        "recovery_cases",
        sa.Column("reminders_enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )

    op.create_table(
        "recovery_reminders",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("case_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("milestone_key", sa.String(length=16), nullable=False),
        sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_read", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("dismissed", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["case_id"], ["recovery_cases.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_recovery_reminder_user_sched", "recovery_reminders", ["user_id", "scheduled_for"])
    op.create_index(
        "uq_recovery_reminder_case_milestone",
        "recovery_reminders",
        ["case_id", "milestone_key"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_recovery_reminder_case_milestone", table_name="recovery_reminders")
    op.drop_index("idx_recovery_reminder_user_sched", table_name="recovery_reminders")
    op.drop_table("recovery_reminders")

    op.drop_column("recovery_cases", "reminders_enabled")
    op.drop_column("recovery_cases", "notes_masked")
    op.drop_column("recovery_cases", "fir_number")
    op.drop_column("recovery_cases", "bank_complaint_ref")
    op.drop_column("recovery_cases", "ncrp_ack_number")
    op.drop_column("recovery_cases", "beneficiary_masked")
    op.drop_column("recovery_cases", "transaction_reference")
    op.drop_column("recovery_cases", "bank_name")
    op.drop_column("recovery_cases", "channel")
