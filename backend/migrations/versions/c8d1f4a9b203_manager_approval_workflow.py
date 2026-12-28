"""manager approval workflow and org unit manager

Revision ID: c8d1f4a9b203
Revises: a7c9e2d4f102
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "c8d1f4a9b203"
down_revision: Union[str, Sequence[str], None] = "a7c9e2d4f102"
branch_labels = None
depends_on = None

NEW_STATUSES = (
    "'AWAITING_PAPER', 'PENDING_MANAGER_APPROVAL', 'REJECTED_BY_MANAGER', "
    "'PENDING_HR_APPROVAL', 'APPROVED', 'REJECTED_BY_HR', "
    "'REJECTED_PAST_72H_DATE', 'AUTO_REJECTED_72H_NO_PAPER', 'CANCELLED_BY_EMPLOYEE'"
)
OLD_STATUSES = (
    "'AWAITING_PAPER', 'PENDING_HR_APPROVAL', 'APPROVED', 'REJECTED_BY_HR', "
    "'REJECTED_PAST_72H_DATE', 'AUTO_REJECTED_72H_NO_PAPER', 'CANCELLED_BY_EMPLOYEE'"
)


def upgrade() -> None:
    op.execute(
        "INSERT INTO roles (code, name_ar) "
        "VALUES ('MANAGER', 'مدير وحدة / موافق مباشر') "
        "ON CONFLICT (code) DO NOTHING"
    )
    op.add_column(
        "org_units",
        sa.Column(
            "manager_employee_id",
            sa.BigInteger(),
            sa.ForeignKey("employees.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_org_units_manager_emp", "org_units", ["manager_employee_id"])

    op.add_column(
        "leave_requests",
        sa.Column(
            "manager_reviewer_id",
            sa.BigInteger(),
            sa.ForeignKey("users.id"),
            nullable=True,
        ),
    )
    op.add_column(
        "leave_requests",
        sa.Column("manager_action_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "leave_requests",
        sa.Column("manager_notes", sa.Text(), nullable=True),
    )
    op.create_index("ix_leave_requests_mgr_rev", "leave_requests", ["manager_reviewer_id"])

    op.drop_constraint("ck_leave_requests_status", "leave_requests", type_="check")
    op.create_check_constraint(
        "ck_leave_requests_status",
        "leave_requests",
        f"status IN ({NEW_STATUSES})",
    )


def downgrade() -> None:
    op.drop_constraint("ck_leave_requests_status", "leave_requests", type_="check")
    op.create_check_constraint(
        "ck_leave_requests_status",
        "leave_requests",
        f"status IN ({OLD_STATUSES})",
    )
    op.drop_index("ix_leave_requests_mgr_rev", table_name="leave_requests")
    op.drop_column("leave_requests", "manager_notes")
    op.drop_column("leave_requests", "manager_action_at")
    op.drop_column("leave_requests", "manager_reviewer_id")

    op.drop_index("ix_org_units_manager_emp", table_name="org_units")
    op.drop_column("org_units", "manager_employee_id")