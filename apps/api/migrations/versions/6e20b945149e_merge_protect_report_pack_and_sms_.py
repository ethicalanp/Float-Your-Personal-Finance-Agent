"""merge protect-report-pack and sms-tracking heads

Revision ID: 6e20b945149e
Revises: b2c3d4e5f6a7, b3d4e5f6a7b8
Create Date: 2026-12-01 15:31:24.174129

"""
from typing import Sequence, Union

# revision identifiers, used by Alembic.
revision: str = '6e20b945149e'
down_revision: Union[str, Sequence[str], None] = ('b2c3d4e5f6a7', 'b3d4e5f6a7b8')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
