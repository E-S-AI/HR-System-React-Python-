from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models import LeaveBalance, LeaveType, ServiceLeaveTier, User
from app.models.hr_policy_docs import LeavePolicySetting
from app.services.audit import log_audit
from app.services.leave_balances import recalc_year_all_employees
from app.services.work_schedules import schedule_on
from app.core.cache import cache_delete_prefix

router = APIRouter(prefix="/leave-policy", tags=["leave-policy"])
admin_only = require_roles("CENTRAL_ADMIN")


class TierItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    min_service_years: int = Field(ge=0, le=60)
    max_service_years: int | None = Field(default=None, ge=1, le=60)
    entitled_days: int = Field(ge=1, le=90)


class LeavePolicyRead(BaseModel):
    accrual_mode: Literal["MONTHLY_CUMULATIVE", "ANNUAL_UPFRONT"]
    accrual_unlock_months: int
    contract_wait_months: int
    max_consecutive_admin_days: int
    allow_advance_borrowing: bool
    hourly_min_minutes: int
    hourly_max_minutes: int
    current_workday_minutes: int
    tiers: list[TierItem]


class LeavePolicyUpdate(BaseModel):
    accrual_mode: Literal["MONTHLY_CUMULATIVE", "ANNUAL_UPFRONT"]
    accrual_unlock_months: int = Field(ge=0, le=24)
    contract_wait_months: int = Field(ge=0, le=24)
    max_consecutive_admin_days: int = Field(ge=1, le=30)
    allow_advance_borrowing: bool
    hourly_min_minutes: int = Field(ge=15, le=240)
    hourly_max_minutes: int = Field(ge=30, le=480)
    tiers: list[TierItem] = Field(min_length=1, max_length=10)


async def get_or_create_policy(db: AsyncSession) -> LeavePolicySetting:
    pol = await db.get(LeavePolicySetting, 1)
    if pol is None:
        pol = LeavePolicySetting(id=1)
        db.add(pol)
        await db.commit()
        await cache_delete_prefix("leave_policy:")
        await db.refresh(pol)
    return pol


@router.get("", response_model=LeavePolicyRead)
async def read_policy(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    pol = await get_or_create_policy(db)
    admin_lt = await db.scalar(select(LeaveType).where(LeaveType.code == "ADMIN"))
    tiers = []
    if admin_lt:
        tiers = (
            await db.scalars(
                select(ServiceLeaveTier)
                .where(ServiceLeaveTier.leave_type_id == admin_lt.id)
                .order_by(ServiceLeaveTier.min_service_years)
            )
        ).all()
    sched = await schedule_on(db, date.today())
    return LeavePolicyRead(
        accrual_mode=pol.accrual_mode,
        accrual_unlock_months=pol.accrual_unlock_months,
        contract_wait_months=pol.contract_wait_months,
        max_consecutive_admin_days=pol.max_consecutive_admin_days,
        allow_advance_borrowing=pol.allow_advance_borrowing,
        hourly_min_minutes=pol.hourly_min_minutes,
        hourly_max_minutes=pol.hourly_max_minutes,
        current_workday_minutes=sched.workday_minutes if sched else 480,
        tiers=[TierItem.model_validate(t) for t in tiers],
    )


@router.put("", response_model=LeavePolicyRead)
async def update_policy(
    data: LeavePolicyUpdate,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(admin_only),
):
    if data.hourly_min_minutes > data.hourly_max_minutes:
        raise HTTPException(status_code=422, detail="الحد الأدنى للساعية أكبر من الحد الأقصى")

    sorted_tiers = sorted(data.tiers, key=lambda t: t.min_service_years)
    if sorted_tiers[0].min_service_years != 0:
        raise HTTPException(status_code=422, detail="يجب أن تبدأ الشريحة الأولى من 0 سنوات خدمة")
    for idx, t in enumerate(sorted_tiers):
        if t.max_service_years is not None and t.max_service_years <= t.min_service_years:
            raise HTTPException(status_code=422, detail="نهاية الشريحة يجب أن تكون أكبر من بدايتها")
        if idx < len(sorted_tiers) - 1:
            nxt = sorted_tiers[idx + 1]
            if t.max_service_years != nxt.min_service_years:
                raise HTTPException(
                    status_code=422,
                    detail="الشرائح يجب أن تكون متصلة دون فجوات أو تداخل (مثلاً 0-5 ثم 5-10)",
                )
    if sorted_tiers[-1].max_service_years is not None:
        raise HTTPException(status_code=422, detail="الشريحة الأخيرة يجب أن تكون مفتوحة (بلا حد أعلى)")

    pol = await get_or_create_policy(db)
    old_snapshot = {
        "accrual_mode": pol.accrual_mode,
        "accrual_unlock_months": pol.accrual_unlock_months,
        "contract_wait_months": pol.contract_wait_months,
        "max_consecutive_admin_days": pol.max_consecutive_admin_days,
        "allow_advance_borrowing": pol.allow_advance_borrowing,
    }

    pol.accrual_mode = data.accrual_mode
    pol.accrual_unlock_months = data.accrual_unlock_months
    pol.contract_wait_months = data.contract_wait_months
    pol.max_consecutive_admin_days = data.max_consecutive_admin_days
    pol.allow_advance_borrowing = data.allow_advance_borrowing
    pol.hourly_min_minutes = data.hourly_min_minutes
    pol.hourly_max_minutes = data.hourly_max_minutes
    pol.updated_by_user_id = actor.id

    # تحديث حدود الإجازة الساعية في leave_types
    hourly_lt = await db.scalar(select(LeaveType).where(LeaveType.code == "HOURLY"))
    if hourly_lt:
        hourly_lt.min_duration_minutes = data.hourly_min_minutes
        hourly_lt.max_duration_minutes = data.hourly_max_minutes

    # تحديث شرائح الخدمة للإجازة الإدارية
    admin_lt = await db.scalar(select(LeaveType).where(LeaveType.code == "ADMIN"))
    if admin_lt:
        await db.execute(
            delete(ServiceLeaveTier).where(ServiceLeaveTier.leave_type_id == admin_lt.id)
        )
        for t in sorted_tiers:
            db.add(
                ServiceLeaveTier(
                    leave_type_id=admin_lt.id,
                    min_service_years=t.min_service_years,
                    max_service_years=t.max_service_years,
                    entitled_days=t.entitled_days,
                )
            )

    log_audit(
        db,
        user_id=actor.id,
        action_type="LEAVE_POLICY_CHANGE",
        target_table="leave_policy_settings",
        target_record_id=1,
        old_data=old_snapshot,
        new_data=data.model_dump(),
    )
    await db.commit()
    await cache_delete_prefix("leave_policy:")
    return await read_policy(db, actor)


@router.post("/sync-year-balances")
async def sync_year_balances(
    year: int | None = None,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(admin_only),
):
    
    target_year = year or date.today().year
    updated = await recalc_year_all_employees(db, target_year, actor.id)
    return {"year": target_year, "updated_balances": updated}