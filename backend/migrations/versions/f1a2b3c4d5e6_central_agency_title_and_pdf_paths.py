"""central agency job title and optional PDF attachment paths

Revision ID: f1a2b3c4d5e6
Revises: e399ea7eb55f
Create Date: 2026-11-30 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'f1a2b3c4d5e6'
down_revision: Union[str, Sequence[str], None] = 'e399ea7eb55f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'employees',
        sa.Column('central_agency_job_title', sa.String(length=200), nullable=True),
    )
    op.add_column(
        'employees',
        sa.Column('id_card_pdf_path', sa.String(length=500), nullable=True),
    )
    op.add_column(
        'employee_qualifications',
        sa.Column('certificate_pdf_path', sa.String(length=500), nullable=True),
    )
    op.add_column(
        'employee_trainings',
        sa.Column('certificate_pdf_path', sa.String(length=500), nullable=True),
    )
    op.add_column(
        'employee_assignments',
        sa.Column('decision_pdf_path', sa.String(length=500), nullable=True),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('employee_assignments', 'decision_pdf_path')
    op.drop_column('employee_trainings', 'certificate_pdf_path')
    op.drop_column('employee_qualifications', 'certificate_pdf_path')
    op.drop_column('employees', 'id_card_pdf_path')
    op.drop_column('employees', 'central_agency_job_title')
