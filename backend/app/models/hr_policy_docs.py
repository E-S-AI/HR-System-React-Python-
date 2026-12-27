from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class LeavePolicySetting(Base):
    """إعدادات سياسة الإجازات القابلة للتعديل من الأدمن المركزي (صف واحد id=1)."""

    __tablename__ = "leave_policy_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    # MONTHLY_CUMULATIVE (تراكمي شهري) | ANNUAL_UPFRONT (سنوي كامل بداية السنة)
    accrual_mode: Mapped[str] = mapped_column(
        String(30), server_default=text("'MONTHLY_CUMULATIVE'")
    )
    accrual_unlock_months: Mapped[int] = mapped_column(Integer, server_default=text("3"))
    contract_wait_months: Mapped[int] = mapped_column(Integer, server_default=text("3"))
    max_consecutive_admin_days: Mapped[int] = mapped_column(Integer, server_default=text("3"))
    allow_advance_borrowing: Mapped[bool] = mapped_column(
        Boolean, server_default=text("false")
    )
    hourly_min_minutes: Mapped[int] = mapped_column(Integer, server_default=text("60"))
    hourly_max_minutes: Mapped[int] = mapped_column(Integer, server_default=text("120"))
    updated_by_user_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class HrDocument(Base):
    """السياسات والإجراءات (POLICY) والقرارات والتعاميم (CIRCULAR) الظاهرة للموظفين."""

    __tablename__ = "hr_documents"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    category: Mapped[str] = mapped_column(String(30), index=True)  # POLICY | CIRCULAR
    title: Mapped[str] = mapped_column(String(300))
    document_number: Mapped[str | None] = mapped_column(String(100))
    issue_date: Mapped[date | None] = mapped_column(Date)
    summary: Mapped[str | None] = mapped_column(Text)
    file_path: Mapped[str | None] = mapped_column(String(500))
    original_filename: Mapped[str | None] = mapped_column(String(255))
    target_governorate_code: Mapped[str | None] = mapped_column(
        String(10), ForeignKey("governorates_matrix.governorate_code"), index=True
    )
    is_pinned: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    created_by_user_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )