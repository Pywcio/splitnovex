"""expense refund details

Revision ID: 45647f3052a2
Revises: b36b1e28f48c
Create Date: 2026-12-09 16:18:17

Dane do zwrotu przy wydatku: numer rachunku (kod QR) i telefon BLIK.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '45647f3052a2'
down_revision: Union[str, Sequence[str], None] = 'b36b1e28f48c'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('expenses', sa.Column('refund_account', sa.String(length=26), nullable=True))
    op.add_column('expenses', sa.Column('refund_blik_phone', sa.String(length=9), nullable=True))


def downgrade() -> None:
    op.drop_column('expenses', 'refund_blik_phone')
    op.drop_column('expenses', 'refund_account')
