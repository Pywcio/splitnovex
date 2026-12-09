"""refund requests

Revision ID: 9bb930928947
Revises: 45647f3052a2
Create Date: 2026-12-09 16:27:57

Prośby dłużnika o dane do zwrotu (rachunek / BLIK).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '9bb930928947'
down_revision: Union[str, Sequence[str], None] = '45647f3052a2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'refund_requests',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('group_id', sa.UUID(), nullable=False),
        sa.Column('requester_id', sa.UUID(), nullable=False),
        sa.Column('recipient_id', sa.UUID(), nullable=False),
        sa.Column('wants_qr', sa.Boolean(), nullable=False),
        sa.Column('wants_blik', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['group_id'], ['groups.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['requester_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['recipient_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_refund_requests_group_id'), 'refund_requests', ['group_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_refund_requests_group_id'), table_name='refund_requests')
    op.drop_table('refund_requests')
