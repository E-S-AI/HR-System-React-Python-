from datetime import date

from fastapi import HTTPException
from sqlalchemy import exists, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Employee,
    LeaveBalance,
    LeavePolicySetting,
    LeaveTransaction,
    LeaveType,
    ServiceLeaveTier,
    User,
)
from app.schemas.leave_balance import BalanceRead
from app.services.leave_calc import (
    accrued_days_as_of,
    completed_years,
    entitlement_days,
    pick_tier,
    service_years_decimal,
)
from app.services.leave_rules import add_months
from app.services.scope import get_scope
from app.services.work_schedules import schedule_on

BATCH = 500


async def get_or_create_policy(db: AsyncSession) -> LeavePolicySetting:
    pol = await db.get(LeavePolicySetting, 1)
    if pol is None:
        pol = LeavePolicySetting(id=1)
        db.add(pol)
        await db.flush()
    return pol


async def visible_employee(db: AsyncSession, actor: User, employee_id: int) -> Employee:
    employee = await db.get(Employee, employee_id)
    scope = await get_scope(db, actor)
    if employee is None or (
        scope is not None
        and not scope.allows(employee.governorate_code, employee.org_unit_id)
    ):
        raise HTTPException(status_code=404, detail="الموظف غير موجود")
    return employee


async def _admin_type(db: AsyncSession) -> LeaveType:
    leave_type = await db.scalar(select(LeaveType).where(LeaveType.code == "ADMIN"))
    if leave_type is None:
        raise HTTPException(status_code=500, detail="نوع الإجازة الإدارية غير موجود، شغّل seed")
    return leave_type


async def _tiers(db: AsyncSession, type_id: int) -> list[ServiceLeaveTier]:
    rows = await db.scalars(
        select(ServiceLeaveTier)
        .where(ServiceLeaveTier.leave_type_id == type_id)
        .order_by(ServiceLeaveTier.min_service_years)
    )
    tiers = list(rows.all())
    if not tiers:
        raise HTTPException(status_code=409, detail="شرائح الإجازة الإدارية غير معرّفة، شغّل seed")
    return tiers


async def compute_available_snapshot(
    db: AsyncSession,
    balance: LeaveBalance,
    employee: Employee | None,
    as_of: date | None = None,
) -> dict:
    """يحسب الرصيد المتراكم والمتاح للسحب حتى تاريخ as_of وفق سياسة الإجازات المعتمدة."""
    mpd = balance.minutes_per_day or 480
    pol = await get_or_create_policy(db)

    if employee is None:
        remaining = balance.entitled_minutes - balance.used_minutes - balance.reserved_minutes
        return {
            "accrued_minutes": balance.entitled_minutes,
            "accrued_days": round(balance.entitled_minutes / mpd, 2),
            "monthly_accrual_minutes": int(round(balance.entitled_minutes / 12)),
            "remaining_minutes": remaining,
            "remaining_days": round(remaining / mpd, 2),
            "accrual_mode": pol.accrual_mode,
            "is_unlocked": True,
            "unlock_date": None,
        }

    today = as_of or date.today()
    ref = date(balance.year, 1, 1)
    tiers = await _tiers(db, balance.leave_type_id)
    tier = pick_tier(tiers, completed_years(employee.state_start_date, ref))
    base_days = tier.entitled_days if tier else 15
    monthly_min = int(round((base_days / 12) * mpd))

    hr_adj = (
        await db.scalar(
            select(func.coalesce(func.sum(LeaveTransaction.delta_minutes), 0)).where(
                LeaveTransaction.balance_id == balance.id,
                LeaveTransaction.transaction_type == "HR_ADJUSTMENT",
            )
        )
        or 0
    )

    wait_months = pol.accrual_unlock_months
    if employee.permanent_or_contract == "متعاقد":
        wait_months = max(wait_months, pol.contract_wait_months)
    unlock_dt = add_months(employee.state_start_date, wait_months) if wait_months > 0 else employee.state_start_date
    is_unlocked = today >= unlock_dt

    if pol.accrual_mode == "ANNUAL_UPFRONT" or pol.allow_advance_borrowing:
        accrued_min = balance.entitled_minutes
    else:
        days_earned = accrued_days_as_of(
            employee.state_start_date,
            balance.year,
            base_days,
            today,
            employee.termination_date,
        )
        accrued_min = max(0, int(round(days_earned * mpd)) + hr_adj)
        # لا يتجاوز المتراكم سقف الاستحقاق السنوي + تسويات HR الموجبة
        max_cap = max(balance.entitled_minutes, balance.entitled_minutes + max(0, hr_adj))
        accrued_min = min(accrued_min, max_cap)

    remaining_min = accrued_min - balance.used_minutes - balance.reserved_minutes
    return {
        "accrued_minutes": accrued_min,
        "accrued_days": round(accrued_min / mpd, 2),
        "monthly_accrual_minutes": monthly_min,
        "remaining_minutes": remaining_min,
        "remaining_days": round(remaining_min / mpd, 2),
        "accrual_mode": pol.accrual_mode,
        "is_unlocked": is_unlocked,
        "unlock_date": None if is_unlocked else unlock_dt,
    }


def to_read(b: LeaveBalance, t: LeaveType, snap: dict | None = None) -> BalanceRead:
    mpd = b.minutes_per_day or 480
    if snap is None:
        remaining = b.entitled_minutes - b.used_minutes - b.reserved_minutes
        snap = {
            "accrued_minutes": b.entitled_minutes,
            "accrued_days": round(b.entitled_minutes / mpd, 2),
            "monthly_accrual_minutes": int(round(b.entitled_minutes / 12)),
            "remaining_minutes": remaining,
            "remaining_days": round(remaining / mpd, 2),
            "accrual_mode": "MONTHLY_CUMULATIVE",
            "is_unlocked": True,
            "unlock_date": None,
        }
    return BalanceRead(
        id=b.id,
        employee_id=b.employee_id,
        leave_type_code=t.code,
        leave_type_name_ar=t.name_ar,
        year=b.year,
        service_years_snapshot=float(b.service_years_snapshot),
        minutes_per_day=b.minutes_per_day,
        entitled_minutes=b.entitled_minutes,
        accrued_minutes=snap["accrued_minutes"],
        accrued_days=snap["accrued_days"],
        monthly_accrual_minutes=snap["monthly_accrual_minutes"],
        used_minutes=b.used_minutes,
        reserved_minutes=b.reserved_minutes,
        remaining_minutes=snap["remaining_minutes"],
        remaining_days=snap["remaining_days"],
        accrual_mode=snap["accrual_mode"],
        is_unlocked=snap["is_unlocked"],
        unlock_date=snap["unlock_date"],
    )


async def list_balances(db: AsyncSession, employee_id: int, year: int) -> list[BalanceRead]:
    rows = (
        await db.execute(
            select(LeaveBalance, LeaveType)
            .join(LeaveType, LeaveType.id == LeaveBalance.leave_type_id)
            .where(LeaveBalance.employee_id == employee_id, LeaveBalance.year == year)
            .order_by(LeaveType.id)
        )
    ).all()
    if not rows:
        return []
    employee = await db.get(Employee, employee_id)
    out: list[BalanceRead] = []
    for b, t in rows:
        snap = await compute_available_snapshot(db, b, employee)
        out.append(to_read(b, t, snap))
    return out


async def balance_with_employee(db: AsyncSession, actor: User, balance_id: int) -> LeaveBalance:
    balance = await db.get(LeaveBalance, balance_id)
    if balance is None:
        raise HTTPException(status_code=404, detail="الرصيد غير موجود")
    await visible_employee(db, actor, balance.employee_id)
    return balance


async def list_transactions(db: AsyncSession, balance_id: int) -> list[LeaveTransaction]:
    rows = await db.scalars(
        select(LeaveTransaction)
        .where(LeaveTransaction.balance_id == balance_id)
        .order_by(LeaveTransaction.id)
    )
    return list(rows.all())


async def _schedule_for_grant_year(db: AsyncSession, year: int):
    today = date.today()
    # للسنة الحالية نأخذ جدول الدوام الساري اليوم (مثلاً دوام 8 ساعات) ثم نرجع لـ 1 يناير كاحتياط
    if year == today.year:
        sch = await schedule_on(db, today)
        if sch is not None:
            return sch
    return (await schedule_on(db, date(year, 1, 1))) or (
        await schedule_on(db, date(year, 12, 31))
    )


# ------------------------------------------------------------------ المنح السنوي
async def grant_year(
    db: AsyncSession, year: int, employee_id: int | None, actor_id: int | None
) -> tuple[int, int]:
    admin = await _admin_type(db)
    tiers = await _tiers(db, admin.id)
    ref = date(year, 1, 1)
    schedule = await _schedule_for_grant_year(db, year)
    if schedule is None:
        raise HTTPException(
            status_code=409, detail=f"لا يوجد جدول دوام ساري لسنة {year}"
        )
    mpd = schedule.workday_minutes

    pending = (
        select(Employee.id, Employee.state_start_date, Employee.termination_date)
        .where(
            Employee.state_start_date <= date(year, 12, 31),
            or_(Employee.termination_date.is_(None), Employee.termination_date >= ref),
            ~exists().where(
                LeaveBalance.employee_id == Employee.id,
                LeaveBalance.leave_type_id == admin.id,
                LeaveBalance.year == year,
            ),
        )
        .order_by(Employee.id)
        .limit(BATCH)
    )
    if employee_id is not None:
        pending = pending.where(Employee.id == employee_id)

    created = 0
    while True:
        rows = (await db.execute(pending)).all()
        if not rows:
            break
        values = []
        for emp_id, start, term_date in rows:
            tier = pick_tier(tiers, completed_years(start, ref))
            if tier is None:
                raise HTTPException(status_code=409, detail="شرائح الخدمة لا تغطي كل المدد")
            days = entitlement_days(start, year, tier.entitled_days, term_date)
            values.append(
                {
                    "employee_id": emp_id,
                    "leave_type_id": admin.id,
                    "year": year,
                    "service_years_snapshot": service_years_decimal(start, ref),
                    "minutes_per_day": mpd,
                    "entitled_minutes": int(round(days * mpd)),
                }
            )
        inserted = (
            await db.execute(
                insert(LeaveBalance)
                .values(values)
                .on_conflict_do_nothing(
                    index_elements=["employee_id", "leave_type_id", "year"]
                )
                .returning(LeaveBalance.id, LeaveBalance.entitled_minutes)
            )
        ).all()
        if inserted:
            await db.execute(
                insert(LeaveTransaction),
                [
                    {
                        "balance_id": bid,
                        "transaction_type": "ANNUAL_GRANT",
                        "delta_minutes": minutes,
                        "notes": f"منح سنوي {year} ({mpd} دقيقة/يوم)",
                        "created_by_user_id": actor_id,
                    }
                    for bid, minutes in inserted
                ],
            )
        await db.commit()
        created += len(inserted)
    return created, mpd


# ------------------------------------------------------------------ إعادة الاحتساب والتسوية
async def _locked_balance(
    db: AsyncSession, employee_id: int, leave_type_id: int, year: int
) -> LeaveBalance:
    balance = await db.scalar(
        select(LeaveBalance)
        .where(
            LeaveBalance.employee_id == employee_id,
            LeaveBalance.leave_type_id == leave_type_id,
            LeaveBalance.year == year,
        )
        .with_for_update()
    )
    if balance is None:
        raise HTTPException(
            status_code=404, detail="لا يوجد رصيد لهذه السنة، شغّل المنح السنوي أولاً"
        )
    return balance


async def recalculate(
    db: AsyncSession, actor: User, employee_id: int, year: int
) -> BalanceRead:
    employee = await visible_employee(db, actor, employee_id)
    admin = await _admin_type(db)
    tiers = await _tiers(db, admin.id)
    balance = await _locked_balance(db, employee.id, admin.id, year)

    ref = date(year, 1, 1)
    tier = pick_tier(tiers, completed_years(employee.state_start_date, ref))
    if tier is None:
        raise HTTPException(status_code=409, detail="شرائح الخدمة لا تغطي هذه المدة")

    schedule = await _schedule_for_grant_year(db, year)
    if schedule is not None and schedule.workday_minutes != balance.minutes_per_day:
        balance.minutes_per_day = schedule.workday_minutes

    expected = int(
        round(
            entitlement_days(
                employee.state_start_date,
                year,
                tier.entitled_days,
                employee.termination_date,
            )
            * balance.minutes_per_day
        )
    )
    granted = await db.scalar(
        select(func.coalesce(func.sum(LeaveTransaction.delta_minutes), 0)).where(
            LeaveTransaction.balance_id == balance.id,
            LeaveTransaction.transaction_type == "ANNUAL_GRANT",
        )
    )
    diff = expected - granted
    balance.service_years_snapshot = service_years_decimal(employee.state_start_date, ref)
    if diff != 0:
        if balance.entitled_minutes + diff < 0:
            await db.rollback()
            raise HTTPException(
                status_code=409, detail="إعادة الاحتساب تجعل الاستحقاق سالباً، راجع الحركات"
            )
        db.add(
            LeaveTransaction(
                balance_id=balance.id,
                transaction_type="ANNUAL_GRANT",
                delta_minutes=diff,
                notes="إعادة احتساب الشريحة ودقائق الدوام",
                created_by_user_id=actor.id,
            )
        )
        balance.entitled_minutes += diff
    await db.commit()
    await db.refresh(balance)
    snap = await compute_available_snapshot(db, balance, employee)
    return to_read(balance, admin, snap)


async def adjust(
    db: AsyncSession,
    actor: User,
    employee_id: int,
    year: int,
    delta_minutes: int,
    notes: str,
) -> BalanceRead:
    if delta_minutes == 0:
        raise HTTPException(status_code=422, detail="قيمة التسوية يجب ألا تكون صفراً")
    employee = await visible_employee(db, actor, employee_id)
    admin = await _admin_type(db)
    balance = await _locked_balance(db, employee_id, admin.id, year)
    if balance.entitled_minutes + delta_minutes < 0:
        await db.rollback()
        raise HTTPException(status_code=409, detail="التسوية تجعل الاستحقاق سالباً")
    db.add(
        LeaveTransaction(
            balance_id=balance.id,
            transaction_type="HR_ADJUSTMENT",
            delta_minutes=delta_minutes,
            notes=notes.strip(),
            created_by_user_id=actor.id,
        )
    )
    balance.entitled_minutes += delta_minutes
    await db.commit()
    await db.refresh(balance)
    snap = await compute_available_snapshot(db, balance, employee)
    return to_read(balance, admin, snap)


async def recalc_balances_from_year(
    db: AsyncSession, employee: Employee, actor_id: int | None, from_year: int
) -> int:
    """يعيد احتساب أرصدة الإجازة الإدارية من سنة معينة فصاعداً (السنوات السابقة تاريخية لا تُمس)."""
    admin = await _admin_type(db)
    tiers = await _tiers(db, admin.id)
    balances = (
        await db.scalars(
            select(LeaveBalance)
            .where(
                LeaveBalance.employee_id == employee.id,
                LeaveBalance.leave_type_id == admin.id,
                LeaveBalance.year >= from_year,
            )
            .order_by(LeaveBalance.year)
            .with_for_update()
        )
    ).all()
    changed = 0
    for b in balances:
        ref = date(b.year, 1, 1)
        tier = pick_tier(tiers, completed_years(employee.state_start_date, ref))
        if tier is None:
            raise HTTPException(status_code=409, detail="شرائح الخدمة لا تغطي هذه المدة")
        expected = int(
            round(
                entitlement_days(
                    employee.state_start_date,
                    b.year,
                    tier.entitled_days,
                    employee.termination_date,
                )
                * b.minutes_per_day
            )
        )
        granted = await db.scalar(
            select(func.coalesce(func.sum(LeaveTransaction.delta_minutes), 0)).where(
                LeaveTransaction.balance_id == b.id,
                LeaveTransaction.transaction_type == "ANNUAL_GRANT",
            )
        )
        diff = expected - granted
        b.service_years_snapshot = service_years_decimal(employee.state_start_date, ref)
        if diff != 0:
            if b.entitled_minutes + diff < 0:
                raise HTTPException(
                    status_code=409,
                    detail=f"إعادة احتساب رصيد {b.year} تجعل الاستحقاق سالباً، راجع الحركات",
                )
            db.add(
                LeaveTransaction(
                    balance_id=b.id,
                    transaction_type="ANNUAL_GRANT",
                    delta_minutes=diff,
                    notes="إعادة احتساب الشريحة بعد تعديل تاريخ بدء العمل بالدولة",
                    created_by_user_id=actor_id,
                )
            )
            b.entitled_minutes += diff
            changed += 1
    return changed


async def recalc_year_all_employees(
    db: AsyncSession, year: int, actor_id: int | None
) -> int:
    """مزامنة أرصدة سنة كاملة لجميع الموظفين بعد تعديل ساعات الدوام (مثل 480 د) أو تعديل الشرائح."""
    admin = await _admin_type(db)
    tiers = await _tiers(db, admin.id)
    schedule = await _schedule_for_grant_year(db, year)
    if schedule is None:
        raise HTTPException(status_code=409, detail=f"لا يوجد جدول دوام ساري لسنة {year}")
    new_mpd = schedule.workday_minutes
    ref = date(year, 1, 1)

    rows = (
        await db.execute(
            select(LeaveBalance, Employee)
            .join(Employee, Employee.id == LeaveBalance.employee_id)
            .where(
                LeaveBalance.leave_type_id == admin.id,
                LeaveBalance.year == year,
            )
            .with_for_update(of=LeaveBalance)
        )
    ).all()

    updated = 0
    for b, emp in rows:
        tier = pick_tier(tiers, completed_years(emp.state_start_date, ref))
        if tier is None:
            continue
        changed_this = False
        if b.minutes_per_day != new_mpd:
            b.minutes_per_day = new_mpd
            changed_this = True

        expected = int(
            round(
                entitlement_days(
                    emp.state_start_date,
                    year,
                    tier.entitled_days,
                    emp.termination_date,
                )
                * new_mpd
            )
        )
        granted = (
            await db.scalar(
                select(func.coalesce(func.sum(LeaveTransaction.delta_minutes), 0)).where(
                    LeaveTransaction.balance_id == b.id,
                    LeaveTransaction.transaction_type == "ANNUAL_GRANT",
                )
            )
            or 0
        )
        diff = expected - granted
        b.service_years_snapshot = service_years_decimal(emp.state_start_date, ref)
        if diff != 0 and b.entitled_minutes + diff >= 0:
            db.add(
                LeaveTransaction(
                    balance_id=b.id,
                    transaction_type="ANNUAL_GRANT",
                    delta_minutes=diff,
                    notes=f"تحديث الأرصدة وفق القرار الجديد ({new_mpd} دقيقة/يوم)",
                    created_by_user_id=actor_id,
                )
            )
            b.entitled_minutes += diff
            changed_this = True

        if changed_this:
            updated += 1

    await db.commit()
    return updated