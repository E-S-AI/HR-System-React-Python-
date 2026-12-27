"""leave policy settings and hr documents

Revision ID: a7c9e2d4f102
Revises: f1a2b3c4d5e6
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "a7c9e2d4f102"
down_revision: Union[str, Sequence[str], None] = "f1a2b3c4d5e6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "leave_policy_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("accrual_mode", sa.String(30), nullable=False, server_default=sa.text("'MONTHLY_CUMULATIVE'")),
        sa.Column("accrual_unlock_months", sa.Integer(), nullable=False, server_default=sa.text("3")),
        sa.Column("contract_wait_months", sa.Integer(), nullable=False, server_default=sa.text("3")),
        sa.Column("max_consecutive_admin_days", sa.Integer(), nullable=False, server_default=sa.text("3")),
        sa.Column("allow_advance_borrowing", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("hourly_min_minutes", sa.Integer(), nullable=False, server_default=sa.text("60")),
        sa.Column("hourly_max_minutes", sa.Integer(), nullable=False, server_default=sa.text("120")),
        sa.Column("updated_by_user_id", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.execute(
        "INSERT INTO leave_policy_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING"
    )

    op.create_table(
        "hr_documents",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("category", sa.String(30), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("document_number", sa.String(100), nullable=True),
        sa.Column("issue_date", sa.Date(), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("file_path", sa.String(500), nullable=True),
        sa.Column("original_filename", sa.String(255), nullable=True),
        sa.Column("target_governorate_code", sa.String(10), sa.ForeignKey("governorates_matrix.governorate_code"), nullable=True),
        sa.Column("is_pinned", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_by_user_id", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_hr_documents_category", "hr_documents", ["category"])
    op.create_index("ix_hr_documents_gov", "hr_documents", ["target_governorate_code"])


def downgrade() -> None:
    op.drop_table("hr_documents")
    op.drop_table("leave_policy_settings")