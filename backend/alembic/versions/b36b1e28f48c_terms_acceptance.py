"""terms acceptance

Revision ID: b36b1e28f48c
Revises: 5fba25185cea
Create Date: 2026-12-09 15:57:25

Istniejące konta dostają NULL — założyły konto, zanim był Regulamin, więc nie
mamy dowodu akceptacji. Przy następnym wejściu zobaczą ekran akceptacji.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b36b1e28f48c'
down_revision: Union[str, Sequence[str], None] = '5fba25185cea'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('terms_accepted_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('users', sa.Column('terms_version', sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'terms_version')
    op.drop_column('users', 'terms_accepted_at')
