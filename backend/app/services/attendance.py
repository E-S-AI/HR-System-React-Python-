"""
Attendance service: Excel/CSV import, Arabic name matching, daily evaluation engine,
BIOMETRIC_DEDUCT transaction creation, and attendance/violations Excel reports.
"""
from __future__ import annotations

import hashlib
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from typing import NamedTuple

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.text import norm_search, to_ascii_digits
from app.models import (
    Employee,
    LeaveBalance,
    LeaveRequest,
    LeaveTransaction,
    LeaveType,
    OrgUnit,
    PublicHoliday,
    User,
    WorkSchedule,
)
from app.models.attendance import AttendanceRecord, AttendanceSyncLog, BiometricDevice
from app.services.excel_utils import clean_cell, norm_text, read_table, to_date, to_text
from app.services.scope import get_scope
from app.services.work_schedules import schedule_on

# Weekend: Friday + Saturday
_WEEKEND_DAYS = {4, 5}  # weekday() 4=Friday, 5=Saturday

# Column name aliases for the 7 platform columns (Arabic headers)
_COL_ALIASES: dict[str, str] = {
    "رقم الموظف": "biometric_user_id",
    "رقم البصمة": "biometric_user_id",
    "كود البصمة": "biometric_user_id",
    "الاسم": "biometric_employee_name",
    "اسم الموظف": "biometric_employee_name",
    "التاريخ": "attendance_date",
    "أول دخول": "first_in",
    "اول دخول": "first_in",
    "أول بصمة": "first_in",
    "آخر خروج": "last_out",
    "اخر خروج": "last_out",
    "آخر بصمة": "last_out",
    "الحالة": "platform_status",
    "الحالة بالنظام": "platform_status",
    "المديرية": "platform_directorate",
    "الوحدة": "platform_directorate",
}


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------

def _map_headers(raw_headers: list) -> dict[int, str]:
    """Return {col_index: field_name} for recognised columns."""
    mapping: dict[int, str] = {}
    for idx, h in enumerate(raw_headers):
        if h is None:
            continue
        normed = norm_text(str(h))
        for arabic, field in _COL_ALIASES.items():
            if norm_text(arabic) == normed:
                mapping[idx] = field
                break
    return mapping


def _parse_time(v) -> time | None:
    """Parse a time value: accepts time, datetime, or HH:MM / HH:MM:SS strings."""
    if v is None:
        return None
    if isinstance(v, datetime):
        return v.time()
    if isinstance(v, time):
        return v
    s = to_ascii_digits(str(v).strip())
    for fmt in ("%H:%M:%S", "%H:%M"):
        try:
            return datetime.strptime(s, fmt).time()
        except ValueError:
            continue
    return None


def _file_hash(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


class ImportOutcome(NamedTuple):
    sync_log: AttendanceSyncLog
    unmapped: list[dict]
    errors: list[dict]


# ---------------------------------------------------------------------------
# Arabic name matching & pure day calculation
# ---------------------------------------------------------------------------

class DayDecision(NamedTuple):
    """Pure result of comparing punches against a schedule's cutoffs."""
    late_minutes: int
    early_leave_minutes: int
    is_late_beyond_cutoff: bool
    is_early_leave_beyond_cutoff: bool
    gross_charged_minutes: int
    status: str


def compute_day(
    first_in: time | None,
    last_out: time | None,
    official_start: time,
    official_end: time,
    late_cutoff: time,
    early_cutoff: time,
) -> DayDecision:
    """
    Pure late/early calculation (no DB).

    late_minutes  = minutes first_in is after official_start.
    early_minutes = minutes last_out is before official_end.
    A cutoff is "crossed" when first_in >= late_cutoff / last_out <= early_cutoff.
    Only crossing a cutoff charges minutes; minutes are still reported otherwise.
    """
    late_min = 0
    early_min = 0
    is_late = False
    is_early = False

    if first_in is not None:
        start_secs = official_start.hour * 3600 + official_start.minute * 60
        in_secs = first_in.hour * 3600 + first_in.minute * 60
        late_min = max(0, (in_secs - start_secs) // 60)
        is_late = first_in >= late_cutoff

    if last_out is not None:
        end_secs = official_end.hour * 3600 + official_end.minute * 60
        out_secs = last_out.hour * 3600 + last_out.minute * 60
        early_min = max(0, (end_secs - out_secs) // 60)
        is_early = last_out <= early_cutoff

    gross = (late_min if is_late else 0) + (early_min if is_early else 0)

    if first_in is None and last_out is None:
        status = "ABSENT"
    elif first_in is None or last_out is None:
        # a single punch cannot prove lateness/early leave: needs review, no auto-charge
        status = "MISSING_PUNCH"
    elif is_late and is_early:
        status = "LATE_AND_EARLY"
    elif is_late:
        status = "LATE"
    elif is_early:
        status = "EARLY_LEAVE"
    else:
        status = "PRESENT"

    if status in ("ABSENT", "MISSING_PUNCH"):
        gross = 0

    return DayDecision(late_min, early_min, is_late, is_early, gross, status)


def net_deduction_minutes(gross_charged_minutes: int, approved_hourly_minutes: int) -> int:
    """Subtract approved HOURLY leave from the gross deduction so it is never double-charged."""
    return max(0, gross_charged_minutes - max(0, approved_hourly_minutes))


async def find_employee_by_biometric_id(
    db: AsyncSession, biometric_user_id: str
) -> Employee | None:
    """Direct match on employees.biometric_code."""
    return await db.scalar(
        select(Employee).where(Employee.biometric_code == biometric_user_id)
    )


async def find_employee_by_name(
    db: AsyncSession, name: str
) -> Employee | None:
    """
    Fuzzy match on full_name_spaced using norm_search:
    all normalised name words must appear in the normalised employee name.
    Returns the unique match or None.
    """
    words = norm_search(name).split()
    if not words:
        return None
    rows = (
        await db.scalars(
            select(Employee).where(
                or_(
                    Employee.employment_status.is_(None),
                    ~Employee.employment_status.ilike("%منتهي%"),
                )
            )
        )
    ).all()
    matches = []
    for emp in rows:
        norm_emp = norm_search(emp.full_name_spaced or "")
        if all(w in norm_emp for w in words):
            matches.append(emp)
    return matches[0] if len(matches) == 1 else None


# ---------------------------------------------------------------------------
# DEVICE CRUD
# ---------------------------------------------------------------------------

async def list_devices(db: AsyncSession) -> list[BiometricDevice]:
    rows = await db.scalars(
        select(BiometricDevice).order_by(BiometricDevice.id)
    )
    return list(rows.all())


async def create_device(
    db: AsyncSession,
    actor: User,
    device_name: str,
    platform_url: str | None,
    org_unit_id: int | None,
) -> BiometricDevice:
    device = BiometricDevice(
        device_name=device_name,
        platform_url=platform_url,
        org_unit_id=org_unit_id,
        is_active=True,
    )
    db.add(device)
    await db.commit()
    await db.refresh(device)
    return device


async def update_device(
    db: AsyncSession, device_id: int, **kwargs
) -> BiometricDevice:
    device = await db.get(BiometricDevice, device_id)
    if device is None:
        raise HTTPException(status_code=404, detail="الجهاز غير موجود")
    for k, v in kwargs.items():
        if v is not None:
            setattr(device, k, v)
    await db.commit()
    await db.refresh(device)
    return device


async def delete_device(db: AsyncSession, device_id: int) -> None:
    device = await db.get(BiometricDevice, device_id)
    if device is None:
        raise HTTPException(status_code=404, detail="الجهاز غير موجود")
    await db.delete(device)
    await db.commit()


# ---------------------------------------------------------------------------
# IMPORT: Excel / CSV
# ---------------------------------------------------------------------------

async def import_attendance_file(
    db: AsyncSession,
    actor: User,
    file_path: Path,
    device_id: int | None = None,
    sheet_name: str | None = None,
    header_row: int = 1,
) -> ImportOutcome:
    """
    Parse an Excel/CSV attendance sheet, resolve employees, persist AttendanceRecord
    rows (upsert on conflict), then run daily evaluation for each new/updated record.
    """
    sync_log = AttendanceSyncLog(
        device_id=device_id,
        sync_source="EXCEL_IMPORT",
    )
    db.add(sync_log)
    await db.flush()

    try:
        headers_raw, rows = read_table(file_path, sheet_name, header_row, max_rows=10000)
    except ValueError as exc:
        sync_log.error_details = str(exc)
        sync_log.finished_at = datetime.now(timezone.utc)
        await db.commit()
        raise HTTPException(status_code=422, detail=str(exc))

    col_map = _map_headers(headers_raw)
    required = {"biometric_user_id", "attendance_date"}
    missing = required - set(col_map.values())
    if missing:
        detail = "أعمدة مطلوبة غير موجودة: " + ", ".join(missing)
        sync_log.error_details = detail
        sync_log.finished_at = datetime.now(timezone.utc)
        await db.commit()
        raise HTTPException(status_code=422, detail=detail)

    bio_cache: dict[str, Employee | None] = {}
    name_cache: dict[str, Employee | None] = {}

    records_fetched = 0
    records_inserted = 0
    records_duplicated = 0
    unmapped: list[dict] = []
    errors: list[dict] = []
    dates_to_evaluate: set[tuple[int, date]] = set()

    for row_num, raw_values in rows:
        records_fetched += 1
        row: dict[str, object] = {}
        for col_idx, field in col_map.items():
            row[field] = raw_values[col_idx] if col_idx < len(raw_values) else None

        try:
            bio_id = to_ascii_digits(str(to_text(row.get("biometric_user_id")) or "").strip())
            if not bio_id:
                raise ValueError("رقم الموظف فارغ")
            att_date = to_date(row.get("attendance_date"))
            if att_date is None:
                raise ValueError("التاريخ فارغ")
        except ValueError as exc:
            errors.append({"row": row_num, "error": str(exc)})
            continue

        first_in = _parse_time(clean_cell(row.get("first_in")))
        last_out = _parse_time(clean_cell(row.get("last_out")))
        platform_status = to_text(row.get("platform_status"))
        platform_directorate = to_text(row.get("platform_directorate"))
        bio_name = to_text(row.get("biometric_employee_name"))

        if bio_id not in bio_cache:
            bio_cache[bio_id] = await find_employee_by_biometric_id(db, bio_id)
        employee: Employee | None = bio_cache[bio_id]

        if employee is None and bio_name:
            if bio_name not in name_cache:
                name_cache[bio_name] = await find_employee_by_name(db, bio_name)
            employee = name_cache[bio_name]
            if employee is not None:
                bio_cache[bio_id] = employee

        existing = await db.scalar(
            select(AttendanceRecord).where(
                AttendanceRecord.biometric_user_id == bio_id,
                AttendanceRecord.attendance_date == att_date,
            )
        )

        if existing is not None:
            records_duplicated += 1
            existing.biometric_employee_name = bio_name
            existing.first_in = first_in
            existing.last_out = last_out
            existing.platform_status = platform_status
            existing.platform_directorate = platform_directorate
            if employee is not None and existing.employee_id is None:
                existing.employee_id = employee.id
            rec = existing
        else:
            rec = AttendanceRecord(
                biometric_user_id=bio_id,
                biometric_employee_name=bio_name,
                attendance_date=att_date,
                first_in=first_in,
                last_out=last_out,
                platform_status=platform_status,
                platform_directorate=platform_directorate,
                employee_id=employee.id if employee else None,
                source_type="EXCEL_IMPORT",
                import_job_id=None,
            )
            db.add(rec)
            records_inserted += 1

        await db.flush()

        if employee is None:
            unmapped.append({
                "row": row_num,
                "biometric_user_id": bio_id,
                "biometric_employee_name": bio_name,
            })
            rec.final_system_status = "UNMAPPED_USER"
        else:
            dates_to_evaluate.add((employee.id, att_date))

    sync_log.records_fetched = records_fetched
    sync_log.records_inserted = records_inserted
    sync_log.records_duplicated = records_duplicated
    sync_log.unmapped_users_count = len(unmapped)
    sync_log.finished_at = datetime.now(timezone.utc)

    if device_id:
        device = await db.get(BiometricDevice, device_id)
        if device:
            device.last_sync_at = sync_log.finished_at
            device.last_sync_status = "OK" if not errors else "PARTIAL"

    await db.commit()

    for emp_id, att_date in dates_to_evaluate:
        await evaluate_attendance(db, emp_id, att_date)

    return ImportOutcome(sync_log, unmapped, errors)


# ---------------------------------------------------------------------------
# DAILY EVALUATION ENGINE
# ---------------------------------------------------------------------------

LATE_CUTOFF = time(8, 20)
EARLY_LEAVE_CUTOFF_SHORT = time(14, 40)   # fallback when no WorkSchedule exists


_INACTIVE_STATUS_PATTERNS = (
    "%منتهي%",
    "%انهاء%",
    "%إنهاء%",
    "%انتهاء%",
    "%مستقيل%",
    "%استقال%",
    "%منقول%",
    "%نقل%",
    "%تقاعد%",
    "%متقاعد%",
    "%مفصول%",
    "%فصل%",
    "%وفا%",
    "%متوف%",
    "%ايقاف%",
    "%إيقاف%",
    "%موقوف%",
    "%مجمد%",
    "%كف يد%",
    "%صرف من الخدمة%",
)


def _on_duty_clause():
    """يشمل الموظفين الفعّالين على رأس عملهم ويستبعد الحالات غير النشطة فقط."""
    return or_(
        Employee.employment_status.is_(None),
        func.trim(Employee.employment_status) == "",
        and_(*[~Employee.employment_status.ilike(pat) for pat in _INACTIVE_STATUS_PATTERNS]),
    )


async def _assert_record_in_scope(
    db: AsyncSession, actor: User | None, rec: AttendanceRecord
) -> None:
    if actor is None:
        return
    scope = await get_scope(db, actor)
    if scope is None:
        return
    emp = await db.get(Employee, rec.employee_id) if rec.employee_id else None
    if emp is None or not scope.allows(emp.governorate_code, emp.org_unit_id):
        raise HTTPException(status_code=404, detail="سجل الحضور غير موجود")


async def _is_holiday(db: AsyncSession, d: date) -> bool:
    return bool(
        await db.scalar(
            select(PublicHoliday.id).where(PublicHoliday.holiday_date == d)
        )
    )


async def _approved_full_day_leave(
    db: AsyncSession, employee_id: int, d: date
) -> LeaveRequest | None:
    """Return an approved full-day leave (not HOURLY) covering date d, if any."""
    leave_type_subq = (
        select(LeaveType.id)
        .where(LeaveType.code != "HOURLY")
        .scalar_subquery()
    )
    return await db.scalar(
        select(LeaveRequest).where(
            LeaveRequest.employee_id == employee_id,
            LeaveRequest.status == "APPROVED",
            LeaveRequest.leave_type_id.in_(leave_type_subq),
            LeaveRequest.start_date <= d,
            LeaveRequest.end_date >= d,
        )
    )


async def _approved_hourly_leave_minutes(
    db: AsyncSession, employee_id: int, d: date
) -> int:
    """Return total approved HOURLY leave minutes for the employee on date d."""
    hourly_type = await db.scalar(
        select(LeaveType.id).where(LeaveType.code == "HOURLY")
    )
    if hourly_type is None:
        return 0
    rows = (
        await db.scalars(
            select(LeaveRequest).where(
                LeaveRequest.employee_id == employee_id,
                LeaveRequest.status == "APPROVED",
                LeaveRequest.leave_type_id == hourly_type,
                LeaveRequest.start_date == d,
            )
        )
    ).all()
    return sum(r.duration_minutes for r in rows)


async def _admin_leave_type(db: AsyncSession) -> LeaveType | None:
    return await db.scalar(select(LeaveType).where(LeaveType.code == "ADMIN"))


async def evaluate_attendance(
    db: AsyncSession, employee_id: int, att_date: date
) -> AttendanceRecord | None:
    """
    Core deduction engine for one (employee, date):

    1. Biometric-exempt employee -> 0 deduction, status PRESENT.
    2. Weekend or public holiday -> 0 deduction, status set.
    3. Approved full-day MISSION/LEAVE -> 0 deduction, link leave request.
    4. Compute raw late_minutes and early_leave_minutes from first_in/last_out
       against the active WorkSchedule cutoffs.
    5. Subtract approved HOURLY leave on the same day (avoid double deduction).
    6. If net charged minutes > 0, write / update a BIOMETRIC_DEDUCT transaction
       in leave_transactions (against ADMIN leave balance).
    7. If a previous BIOMETRIC_DEDUCT exists and new net is 0, remove it.
    """
    rec = await db.scalar(
        select(AttendanceRecord)
        .where(
            AttendanceRecord.employee_id == employee_id,
            AttendanceRecord.attendance_date == att_date,
        )
        .with_for_update()
    )
    if rec is None:
        return None

    employee = await db.get(Employee, employee_id)
    if employee is None:
        return rec

    # ---- biometric exempt employee ----
    if employee.is_biometric_exempt:
        rec.final_system_status = "PRESENT"
        rec.late_minutes = 0
        rec.early_leave_minutes = 0
        rec.is_late_beyond_cutoff = False
        rec.is_early_leave_beyond_cutoff = False
        rec.hourly_leave_minutes_charged = 0
        rec.counted_as_hourly_leave = False
        if not rec.review_notes:
            rec.review_notes = employee.biometric_exempt_reason or "معفى من البصمة"
        await _remove_biometric_deduct(db, rec.id)
        await db.commit()
        return rec

    # ---- weekend ----
    if att_date.weekday() in _WEEKEND_DAYS:
        rec.final_system_status = "WEEKEND"
        rec.late_minutes = 0
        rec.early_leave_minutes = 0
        rec.is_late_beyond_cutoff = False
        rec.is_early_leave_beyond_cutoff = False
        rec.hourly_leave_minutes_charged = 0
        rec.counted_as_hourly_leave = False
        await _remove_biometric_deduct(db, rec.id)
        await db.commit()
        return rec

    # ---- public holiday ----
    if await _is_holiday(db, att_date):
        rec.final_system_status = "OFFICIAL_HOLIDAY"
        rec.late_minutes = 0
        rec.early_leave_minutes = 0
        rec.is_late_beyond_cutoff = False
        rec.is_early_leave_beyond_cutoff = False
        rec.hourly_leave_minutes_charged = 0
        rec.counted_as_hourly_leave = False
        await _remove_biometric_deduct(db, rec.id)
        await db.commit()
        return rec

    # ---- approved full-day leave ----
    full_day = await _approved_full_day_leave(db, employee_id, att_date)
    if full_day is not None:
        lt = await db.get(LeaveType, full_day.leave_type_id)
        status = "ON_MISSION" if (lt and lt.code == "MISSION") else "ON_LEAVE"
        rec.final_system_status = status
        rec.linked_leave_request_id = full_day.id
        rec.late_minutes = 0
        rec.early_leave_minutes = 0
        rec.is_late_beyond_cutoff = False
        rec.is_early_leave_beyond_cutoff = False
        rec.hourly_leave_minutes_charged = 0
        rec.counted_as_hourly_leave = False
        await _remove_biometric_deduct(db, rec.id)
        await db.commit()
        return rec

    # ---- active work schedule ----
    schedule = await schedule_on(db, att_date)
    if schedule is not None:
        official_start = schedule.official_start_time
        official_end = schedule.official_end_time
        late_cutoff = schedule.late_cutoff_time
        early_cutoff = schedule.early_leave_cutoff_time
    else:
        official_start = time(8, 0)
        official_end = time(15, 0)
        late_cutoff = LATE_CUTOFF
        early_cutoff = EARLY_LEAVE_CUTOFF_SHORT

    decision = compute_day(
        rec.first_in, rec.last_out, official_start, official_end, late_cutoff, early_cutoff
    )

    rec.late_minutes = decision.late_minutes
    rec.early_leave_minutes = decision.early_leave_minutes
    rec.is_late_beyond_cutoff = decision.is_late_beyond_cutoff
    rec.is_early_leave_beyond_cutoff = decision.is_early_leave_beyond_cutoff

    gross_charged = decision.gross_charged_minutes

    if gross_charged == 0:
        rec.hourly_leave_minutes_charged = 0
        rec.counted_as_hourly_leave = False
        rec.final_system_status = decision.status
        await _remove_biometric_deduct(db, rec.id)
        await db.commit()
        return rec

    # ---- subtract approved HOURLY leave to avoid double deduction ----
    hourly_approved = await _approved_hourly_leave_minutes(db, employee_id, att_date)
    net_charged = net_deduction_minutes(gross_charged, hourly_approved)
    rec.hourly_leave_minutes_charged = min(gross_charged, hourly_approved)
    rec.counted_as_hourly_leave = hourly_approved > 0
    rec.final_system_status = decision.status

    if net_charged == 0:
        await _remove_biometric_deduct(db, rec.id)
        await db.commit()
        return rec

    # ---- write / update BIOMETRIC_DEDUCT transaction ----
    await _upsert_biometric_deduct(db, rec, employee_id, att_date, net_charged)
    await db.commit()
    return rec


async def _remove_biometric_deduct(db: AsyncSession, att_record_id: int) -> None:
    """Remove an existing BIOMETRIC_DEDUCT transaction linked to this record, if any."""
    tx = await db.scalar(
        select(LeaveTransaction)
        .where(
            LeaveTransaction.attendance_record_id == att_record_id,
            LeaveTransaction.transaction_type == "BIOMETRIC_DEDUCT",
        )
        .with_for_update()
    )
    if tx is None:
        return
    balance = await db.scalar(
        select(LeaveBalance)
        .where(LeaveBalance.id == tx.balance_id)
        .with_for_update()
    )
    if balance is not None:
        balance.used_minutes = max(0, balance.used_minutes + tx.delta_minutes)
    await db.delete(tx)


async def _upsert_biometric_deduct(
    db: AsyncSession,
    rec: AttendanceRecord,
    employee_id: int,
    att_date: date,
    net_charged: int,
) -> None:
    """Create or update the BIOMETRIC_DEDUCT transaction and adjust LeaveBalance."""
    year = att_date.year
    admin_type = await _admin_leave_type(db)
    if admin_type is None:
        return

    balance = await db.scalar(
        select(LeaveBalance)
        .where(
            LeaveBalance.employee_id == employee_id,
            LeaveBalance.leave_type_id == admin_type.id,
            LeaveBalance.year == year,
        )
        .with_for_update()
    )
    if balance is None:
        return

    existing_tx = await db.scalar(
        select(LeaveTransaction)
        .where(
            LeaveTransaction.attendance_record_id == rec.id,
            LeaveTransaction.transaction_type == "BIOMETRIC_DEDUCT",
        )
        .with_for_update()
    )

    if existing_tx is not None:
        old_delta = existing_tx.delta_minutes  # negative
        balance.used_minutes = max(0, balance.used_minutes + old_delta)
        existing_tx.delta_minutes = -net_charged
        balance.used_minutes += net_charged
    else:
        db.add(
            LeaveTransaction(
                balance_id=balance.id,
                leave_request_id=None,
                attendance_record_id=rec.id,
                transaction_type="BIOMETRIC_DEDUCT",
                delta_minutes=-net_charged,
                notes=f"خصم بصمة بتاريخ {att_date.isoformat()}",
            )
        )
        balance.used_minutes += net_charged


# ---------------------------------------------------------------------------
# BATCH RE-EVALUATE
# ---------------------------------------------------------------------------

async def re_evaluate_range(
    db: AsyncSession, date_from: date, date_to: date, employee_id: int | None = None
) -> dict:
    """Re-run evaluation for all records in a date range (optionally for one employee)."""
    q = select(AttendanceRecord).where(
        AttendanceRecord.attendance_date >= date_from,
        AttendanceRecord.attendance_date <= date_to,
        AttendanceRecord.employee_id.isnot(None),
    )
    if employee_id is not None:
        q = q.where(AttendanceRecord.employee_id == employee_id)

    recs = (await db.scalars(q)).all()
    evaluated = 0
    for rec in recs:
        await evaluate_attendance(db, rec.employee_id, rec.attendance_date)
        evaluated += 1
    return {"evaluated": evaluated}


# ---------------------------------------------------------------------------
# QUERIES
# ---------------------------------------------------------------------------

async def list_records(
    db: AsyncSession,
    date_from: date | None = None,
    date_to: date | None = None,
    employee_id: int | None = None,
    status: str | None = None,
    limit: int = 200,
    offset: int = 0,
    actor: User | None = None,
) -> list[AttendanceRecord]:
    scope = await get_scope(db, actor) if actor is not None else None
    q = (
        select(AttendanceRecord, Employee.full_name_spaced, Employee.employee_code)
        .outerjoin(Employee, Employee.id == AttendanceRecord.employee_id)
        .order_by(AttendanceRecord.attendance_date.desc(), AttendanceRecord.id)
    )
    if scope is not None:
        q = q.where(AttendanceRecord.employee_id.is_not(None), scope.employee_filter())
    if date_from:
        q = q.where(AttendanceRecord.attendance_date >= date_from)
    if date_to:
        q = q.where(AttendanceRecord.attendance_date <= date_to)
    if employee_id:
        q = q.where(AttendanceRecord.employee_id == employee_id)
    if status:
        q = q.where(AttendanceRecord.final_system_status == status)
    q = q.limit(limit).offset(offset)

    rows = (await db.execute(q)).all()
    results: list[AttendanceRecord] = []
    for rec, emp_name, emp_code in rows:
        rec.employee_name = emp_name
        rec.employee_code = emp_code
        results.append(rec)
    return results


async def get_record(
    db: AsyncSession, record_id: int, actor: User | None = None
) -> AttendanceRecord:
    rec = await db.get(AttendanceRecord, record_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="سجل الحضور غير موجود")
    await _assert_record_in_scope(db, actor, rec)
    return rec


async def review_record(
    db: AsyncSession,
    actor: User,
    record_id: int,
    final_system_status: str,
    review_notes: str | None,
) -> AttendanceRecord:
    rec = await db.scalar(
        select(AttendanceRecord)
        .where(AttendanceRecord.id == record_id)
        .with_for_update()
    )
    if rec is None:
        raise HTTPException(status_code=404, detail="سجل الحضور غير موجود")
    await _assert_record_in_scope(db, actor, rec)
    rec.final_system_status = final_system_status
    rec.review_notes = review_notes
    rec.reviewed_by_user_id = actor.id
    rec.reviewed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(rec)
    return rec


# ---------------------------------------------------------------------------
# REPORT EXPORTS & 72H NO-PUNCH ALERT
# ---------------------------------------------------------------------------

_STATUS_AR = {
    "PRESENT": "حضور",
    "LATE": "تأخير",
    "EARLY_LEAVE": "انصراف مبكر",
    "LATE_AND_EARLY": "تأخير وانصراف مبكر",
    "ON_LEAVE": "إجازة",
    "ON_MISSION": "مهمة",
    "OFFICIAL_HOLIDAY": "عطلة رسمية",
    "WEEKEND": "عطلة نهاية الأسبوع",
    "ABSENT": "غياب",
    "MISSING_PUNCH": "بصمة ناقصة",
    "UNMAPPED_USER": "مستخدم غير مرتبط",
}

_PENDING_LEAVE_AR = {
    "AWAITING_PAPER": "يوجد طلب إجازة بانتظار المرفق الورقي",
    "PENDING_HR_APPROVAL": "يوجد طلب إجازة بانتظار موافقة HR",
    "PENDING_HR_APPROVAL": "يوجد طلب إجازة بانتظار موافقة HR",
}


async def build_attendance_report(
    db: AsyncSession,
    date_from: date,
    date_to: date,
    governorate_code: str | None = None,
    org_unit_id: int | None = None,
    employee_id: int | None = None,
    status: str | None = None,
    actor: User | None = None,
) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    from app.services.excel_utils import put_cell, workbook_bytes

    scope = await get_scope(db, actor) if actor is not None else None

    q = (
        select(AttendanceRecord, Employee)
        .join(Employee, Employee.id == AttendanceRecord.employee_id)
        .where(
            AttendanceRecord.attendance_date >= date_from,
            AttendanceRecord.attendance_date <= date_to,
        )
    )
    if scope is not None:
        q = q.where(scope.employee_filter())
    if governorate_code:
        q = q.where(Employee.governorate_code == governorate_code)
    if org_unit_id is not None:
        q = q.where(Employee.org_unit_id == org_unit_id)
    if employee_id is not None:
        q = q.where(Employee.id == employee_id)
    if status:
        q = q.where(AttendanceRecord.final_system_status == status)

    rows = (await db.execute(q)).all()
    org_names: dict[int, str] = {
        u.id: u.name_ar for u in (await db.scalars(select(OrgUnit))).all()
    }

    # ترتيب منظم: الإدارة المركزية / الوحدة التنظيمية -> اسم الموظف -> التاريخ
    def _sort_key(item):
        rec, emp = item
        unit = org_names.get(emp.org_unit_id, "") if emp.org_unit_id else (rec.platform_directorate or "غير محدد")
        is_central = 0 if ("الوزارة" in unit or "المركزية" in unit or "وزارة التنمية" in unit) else 1
        return (is_central, unit, emp.full_name_spaced or "", rec.attendance_date)

    rows.sort(key=_sort_key)

    # جلب السجلات غير المرتبطة لنفس الفترة في ورقة مستقلة للمراجعة (للمركزية فقط)
    unmapped_rows = []
    if scope is None and not governorate_code and org_unit_id is None and employee_id is None:
        unmapped_rows = list(
            (
                await db.scalars(
                    select(AttendanceRecord)
                    .where(
                        AttendanceRecord.employee_id.is_(None),
                        AttendanceRecord.attendance_date >= date_from,
                        AttendanceRecord.attendance_date <= date_to,
                    )
                    .order_by(
                        AttendanceRecord.platform_directorate,
                        AttendanceRecord.biometric_employee_name,
                        AttendanceRecord.attendance_date,
                    )
                )
            ).all()
        )

    wb = Workbook()
    header_fill = PatternFill(start_color="0B2E25", end_color="0B2E25", fill_type="solid")
    header_font = Font(bold=True, color="CEB682")
    absent_fill = PatternFill(start_color="FDE8E8", end_color="FDE8E8", fill_type="solid")
    warn_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    ok_fill = PatternFill(start_color="ECFDF5", end_color="ECFDF5", fill_type="solid")

    def style_sheet(ws, col_widths: list[int]) -> None:
        ws.sheet_view.rightToLeft = True
        ws.freeze_panes = "A2"
        if ws.max_row >= 1 and ws.max_column >= 1:
            ws.auto_filter.ref = f"A1:{get_column_letter(ws.max_column)}{ws.max_row}"
        for idx, width in enumerate(col_widths, start=1):
            ws.column_dimensions[get_column_letter(idx)].width = width
            cell = ws.cell(row=1, column=idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="center", vertical="center")

    # تجميع إحصائيات المديريات + الإجماليات
    dir_stats: dict[str, dict[str, int]] = {}
    present = absent = late_cnt = early_cnt = missing_cnt = 0
    total_late = total_early = 0

    # --- الورقة 1: ملخص المديريات والجهات ---
    ws_dir = wb.active
    ws_dir.title = "ملخص المديريات"

    # --- الورقة 2: تفاصيل الحضور ---
    ws_det = wb.create_sheet("تقرير الحضور التفصيلي")
    det_headers = [
        "الجهة / الوحدة التنظيمية",
        "جهة البصامة",
        "كود الموظف",
        "معرف البصامة",
        "اسم الموظف",
        "الرقم الوطني",
        "التاريخ",
        "أول دخول",
        "آخر خروج",
        "حالة النظام",
        "دقائق التأخير",
        "دقائق الانصراف المبكر",
        "ملاحظات",
    ]
    for col, h in enumerate(det_headers, start=1):
        put_cell(ws_det, 1, col, h)

    for idx, (rec, emp) in enumerate(rows, start=2):
        st = rec.final_system_status or ""
        status_label = _STATUS_AR.get(st, st)
        unit_name = (
            org_names.get(emp.org_unit_id, "")
            if emp.org_unit_id
            else (rec.platform_directorate or "غير محدد")
        )
        stat = dir_stats.setdefault(
            unit_name,
            {"total": 0, "present": 0, "absent": 0, "late": 0, "early": 0, "missing": 0, "late_min": 0},
        )
        stat["total"] += 1

        if st in ("PRESENT", "LATE", "EARLY_LEAVE", "LATE_AND_EARLY"):
            present += 1
            stat["present"] += 1
        if st == "ABSENT":
            absent += 1
            stat["absent"] += 1
        if st == "MISSING_PUNCH":
            missing_cnt += 1
            stat["missing"] += 1
        if rec.late_minutes > 0:
            late_cnt += 1
            total_late += rec.late_minutes
            stat["late"] += 1
            stat["late_min"] += rec.late_minutes
        if rec.early_leave_minutes > 0:
            early_cnt += 1
            total_early += rec.early_leave_minutes
            stat["early"] += 1

        vals = [
            unit_name,
            rec.platform_directorate or "",
            emp.employee_code or "",
            rec.biometric_user_id,
            emp.full_name_spaced,
            emp.national_id or "",
            rec.attendance_date.isoformat(),
            rec.first_in.strftime("%H:%M:%S") if rec.first_in else "",
            rec.last_out.strftime("%H:%M:%S") if rec.last_out else "",
            status_label,
            rec.late_minutes,
            rec.early_leave_minutes,
            rec.review_notes or "",
        ]
        row_fill = absent_fill if st == "ABSENT" else (
            warn_fill if st in ("LATE", "EARLY_LEAVE", "LATE_AND_EARLY", "MISSING_PUNCH") else (
                ok_fill if st == "PRESENT" else None
            )
        )
        for c_idx, v in enumerate(vals, start=1):
            c = put_cell(ws_det, idx, c_idx, v)
            if row_fill is not None and c_idx == 10:
                c.fill = row_fill

    style_sheet(ws_det, [32, 32, 16, 14, 28, 16, 13, 12, 12, 18, 13, 16, 26])

    # تعبئة الورقة 1: ملخص المديريات
    dir_headers = [
        "الجهة / المديرية",
        "إجمالي السجلات",
        "أيام الحضور",
        "أيام الغياب",
        "مرات التأخير",
        "مجموع دقائق التأخير",
        "مرات الانصراف المبكر",
        "بصمات ناقصة",
    ]
    for col, h in enumerate(dir_headers, start=1):
        put_cell(ws_dir, 1, col, h)

    for r_idx, (unit_name, s) in enumerate(dir_stats.items(), start=2):
        for c_idx, v in enumerate(
            [unit_name, s["total"], s["present"], s["absent"], s["late"], s["late_min"], s["early"], s["missing"]],
            start=1,
        ):
            put_cell(ws_dir, r_idx, c_idx, v)

    style_sheet(ws_dir, [38, 16, 14, 14, 14, 20, 18, 14])

    # --- الورقة 3: الملخص العام ---
    ws_sum = wb.create_sheet("الملخص العام")
    put_cell(ws_sum, 1, 1, "البند")
    put_cell(ws_sum, 1, 2, "القيمة")
    items = [
        ("الفترة", f"{date_from.isoformat()} — {date_to.isoformat()}"),
        ("عدد المديريات / الجهات", len(dir_stats)),
        ("إجمالي السجلات المرتبطة", len(rows)),
        ("سجلات غير مرتبطة بموظفين", len(unmapped_rows)),
        ("أيام الحضور", present),
        ("أيام الغياب", absent),
        ("بصمات ناقصة (دخول أو خروج فقط)", missing_cnt),
        ("مرات التأخير", late_cnt),
        ("إجمالي دقائق التأخير", total_late),
        ("مرات الانصراف المبكر", early_cnt),
        ("إجمالي دقائق الانصراف المبكر", total_early),
    ]
    for i, (k, v) in enumerate(items, start=2):
        put_cell(ws_sum, i, 1, k).font = Font(bold=True)
        put_cell(ws_sum, i, 2, v)
    style_sheet(ws_sum, [34, 26])

    # --- الورقة 4: غير المرتبطين للمراجعة ---
    if unmapped_rows:
        ws_un = wb.create_sheet("غير مرتبطين للمراجعة")
        un_headers = ["معرف البصامة", "الاسم بالبصامة", "جهة البصامة", "التاريخ", "أول دخول", "آخر خروج", "الحالة بالبصامة"]
        for col, h in enumerate(un_headers, start=1):
            put_cell(ws_un, 1, col, h)
        for r_idx, u in enumerate(unmapped_rows, start=2):
            vals = [
                u.biometric_user_id,
                u.biometric_employee_name or "",
                u.platform_directorate or "",
                u.attendance_date.isoformat(),
                u.first_in.strftime("%H:%M:%S") if u.first_in else "",
                u.last_out.strftime("%H:%M:%S") if u.last_out else "",
                u.platform_status or "",
            ]
            for c_idx, v in enumerate(vals, start=1):
                put_cell(ws_un, r_idx, c_idx, v)
        style_sheet(ws_un, [15, 30, 36, 13, 12, 12, 16])

    return workbook_bytes(wb)


async def build_violations_report(
    db: AsyncSession,
    date_from: date,
    date_to: date,
    governorate_code: str | None = None,
    org_unit_id: int | None = None,
    employee_id: int | None = None,
    actor: User | None = None,
) -> bytes:
    """
    يبني ملف Excel للمخالفات (الغياب غير المبرر، التأخير الصباحي، الانصراف المبكر)
    مقسّماً إلى 4 أوراق للموظفين على رأس عملهم وغير المعفيين من البصمة،
    مع استبعاد العطل الرسمية والأسبوعية والإجازات المعتمدة.
    """
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill

    from app.services.excel_utils import put_cell, workbook_bytes

    if date_from > date_to:
        raise HTTPException(status_code=422, detail="تاريخ البداية يجب أن يسبق تاريخ النهاية")
    if (date_to - date_from).days > 366:
        raise HTTPException(status_code=422, detail="الحد الأقصى لفترة التقرير هو سنة واحدة")

    scope = await get_scope(db, actor) if actor is not None else None

    # 1) الموظفون على رأس عملهم وغير المعفيين من البصمة ضمن الفلاتر والنطاق
    emp_q = select(Employee).where(
        Employee.state_start_date <= date_to,
        or_(Employee.termination_date.is_(None), Employee.termination_date >= date_from),
        _on_duty_clause(),
        Employee.is_biometric_exempt.is_not(True),
    )
    if scope is not None:
        emp_q = emp_q.where(scope.employee_filter())
    if governorate_code:
        emp_q = emp_q.where(Employee.governorate_code == governorate_code)
    if org_unit_id is not None:
        emp_q = emp_q.where(Employee.org_unit_id == org_unit_id)
    if employee_id is not None:
        emp_q = emp_q.where(Employee.id == employee_id)
    employees = list((await db.scalars(emp_q.order_by(Employee.full_name_spaced))).all())
    emp_ids = [e.id for e in employees]

    org_names: dict[int, str] = {
        u.id: u.name_ar for u in (await db.scalars(select(OrgUnit))).all()
    }

    # 2) العطل الرسمية وأيام العمل الفعلية
    holidays: set[date] = set(
        (
            await db.scalars(
                select(PublicHoliday.holiday_date).where(
                    PublicHoliday.holiday_date >= date_from,
                    PublicHoliday.holiday_date <= date_to,
                )
            )
        ).all()
    )
    absence_cutoff = min(date_to, date.today())
    working_days: list[date] = []
    cur = date_from
    while cur <= date_to:
        if cur.weekday() not in _WEEKEND_DAYS and cur not in holidays:
            working_days.append(cur)
        cur += timedelta(days=1)

    # 3) سجلات البصمة وخصوماتها والإجازات المتقاطعة مع الفترة
    rec_map: dict[tuple[int, date], AttendanceRecord] = {}
    deduct_by_rec: dict[int, int] = {}
    approved_full: set[tuple[int, date]] = set()
    pending_full: dict[tuple[int, date], str] = {}

    if emp_ids:
        recs = (
            await db.scalars(
                select(AttendanceRecord).where(
                    AttendanceRecord.employee_id.in_(emp_ids),
                    AttendanceRecord.attendance_date >= date_from,
                    AttendanceRecord.attendance_date <= date_to,
                )
            )
        ).all()
        rec_ids: list[int] = []
        for r in recs:
            rec_map[(r.employee_id, r.attendance_date)] = r
            rec_ids.append(r.id)

        if rec_ids:
            txs = (
                await db.scalars(
                    select(LeaveTransaction).where(
                        LeaveTransaction.attendance_record_id.in_(rec_ids),
                        LeaveTransaction.transaction_type == "BIOMETRIC_DEDUCT",
                    )
                )
            ).all()
            for tx in txs:
                if tx.attendance_record_id is not None:
                    deduct_by_rec[tx.attendance_record_id] = (
                        deduct_by_rec.get(tx.attendance_record_id, 0) + abs(tx.delta_minutes)
                    )

        leaves = (
            await db.execute(
                select(LeaveRequest, LeaveType.code)
                .join(LeaveType, LeaveType.id == LeaveRequest.leave_type_id)
                .where(
                    LeaveRequest.employee_id.in_(emp_ids),
                    LeaveRequest.status.in_(
                        ("APPROVED", "AWAITING_PAPER", "PENDING_MANAGER_APPROVAL", "PENDING_HR_APPROVAL")
                    ),
                    LeaveRequest.start_date <= date_to,
                    LeaveRequest.end_date >= date_from,
                )
            )
        ).all()
        for lr, lt_code in leaves:
            if lt_code == "HOURLY":
                continue
            d_s = max(lr.start_date, date_from)
            d_e = min(lr.end_date, date_to)
            d_cur = d_s
            while d_cur <= d_e:
                if lr.status == "APPROVED":
                    approved_full.add((lr.employee_id, d_cur))
                else:
                    pending_full.setdefault(
                        (lr.employee_id, d_cur), _PENDING_LEAVE_AR.get(lr.status, lr.status)
                    )
                d_cur += timedelta(days=1)

    # 4) تجميع المخالفات الثلاث والملخص
    absences_rows: list[list] = []
    late_rows: list[list] = []
    early_rows: list[list] = []
    summary_rows: list[list] = []

    for emp in employees:
        unit_name = org_names.get(emp.org_unit_id, "") if emp.org_unit_id else ""
        emp_abs = emp_late_cnt = emp_late_min = emp_early_cnt = emp_early_min = 0
        emp_missing = emp_deducted = 0

        for d in working_days:
            if emp.state_start_date and d < emp.state_start_date:
                continue
            if emp.termination_date and d > emp.termination_date:
                continue

            rec = rec_map.get((emp.id, d))
            if rec is None:
                if d <= absence_cutoff and (emp.id, d) not in approved_full:
                    emp_abs += 1
                    note = pending_full.get((emp.id, d), "لا يوجد سجل بصمة ولا إجازة معتمدة")
                    absences_rows.append([
                        emp.employee_code or "",
                        emp.full_name_spaced,
                        emp.national_id or "",
                        unit_name,
                        d.isoformat(),
                        "غياب غير مبرر (بلا سجل بصمة)",
                        note,
                    ])
                continue

            st = rec.final_system_status or ""
            day_deduct = deduct_by_rec.get(rec.id, 0)
            emp_deducted += day_deduct

            is_unjustified_absent = st == "ABSENT" or (
                rec.first_in is None
                and rec.last_out is None
                and st not in ("ON_LEAVE", "ON_MISSION", "OFFICIAL_HOLIDAY", "WEEKEND", "PRESENT")
                and (emp.id, d) not in approved_full
            )
            if is_unjustified_absent:
                emp_abs += 1
                note = rec.review_notes or pending_full.get(
                    (emp.id, d), "سجل بصمة بدون دخول أو خروج"
                )
                absences_rows.append([
                    emp.employee_code or "",
                    emp.full_name_spaced,
                    emp.national_id or "",
                    unit_name,
                    d.isoformat(),
                    _STATUS_AR.get(st, "غياب غير مبرر"),
                    note,
                ])
                continue

            if st == "MISSING_PUNCH":
                emp_missing += 1

            if rec.is_late_beyond_cutoff or st in ("LATE", "LATE_AND_EARLY"):
                late_min = rec.late_minutes or 0
                emp_late_cnt += 1
                emp_late_min += late_min
                late_rows.append([
                    emp.employee_code or "",
                    emp.full_name_spaced,
                    emp.national_id or "",
                    unit_name,
                    d.isoformat(),
                    rec.first_in.strftime("%H:%M") if rec.first_in else "",
                    late_min,
                    rec.hourly_leave_minutes_charged or 0,
                    day_deduct,
                    _STATUS_AR.get(st, st),
                    rec.review_notes or "",
                ])

            if rec.is_early_leave_beyond_cutoff or st in ("EARLY_LEAVE", "LATE_AND_EARLY"):
                early_min = rec.early_leave_minutes or 0
                emp_early_cnt += 1
                emp_early_min += early_min
                early_rows.append([
                    emp.employee_code or "",
                    emp.full_name_spaced,
                    emp.national_id or "",
                    unit_name,
                    d.isoformat(),
                    rec.last_out.strftime("%H:%M") if rec.last_out else "",
                    early_min,
                    rec.hourly_leave_minutes_charged or 0,
                    day_deduct,
                    _STATUS_AR.get(st, st),
                    rec.review_notes or "",
                ])

        if emp_abs or emp_late_cnt or emp_early_cnt or emp_missing:
            summary_rows.append([
                emp.employee_code or "",
                emp.full_name_spaced,
                emp.national_id or "",
                unit_name,
                emp_abs,
                emp_late_cnt,
                emp_late_min,
                emp_early_cnt,
                emp_early_min,
                emp_missing,
                emp_deducted,
            ])

    # 5) بناء ملف Excel بالأوراق الأربع
    wb = Workbook()
    header_fill = PatternFill(start_color="0B2E25", end_color="0B2E25", fill_type="solid")
    header_font = Font(bold=True, color="CEB682")

    def fill_sheet(ws, title: str, headers: list[str], data_rows: list[list]) -> None:
        ws.title = title
        ws.sheet_view.rightToLeft = True
        for col, h in enumerate(headers, start=1):
            c = put_cell(ws, 1, col, h)
            c.font = header_font
            c.fill = header_fill
            ws.column_dimensions[c.column_letter].width = 22
        for r_idx, vals in enumerate(data_rows, start=2):
            for c_idx, v in enumerate(vals, start=1):
                put_cell(ws, r_idx, c_idx, v)

    fill_sheet(
        wb.active,
        "ملخص المخالفات",
        [
            "الكود",
            "اسم الموظف",
            "الرقم الوطني",
            "الوحدة التنظيمية",
            "أيام الغياب غير المبرر",
            "مرات التأخير",
            "مجموع دقائق التأخير",
            "مرات الانصراف المبكر",
            "مجموع دقائق الانصراف المبكر",
            "بصمات ناقصة (للمراجعة)",
            "إجمالي الدقائق المخصومة من الرصيد",
        ],
        summary_rows,
    )
    fill_sheet(
        wb.create_sheet(),
        "الغيابات غير المبررة",
        ["الكود", "اسم الموظف", "الرقم الوطني", "الوحدة التنظيمية", "التاريخ", "الحالة", "ملاحظات"],
        absences_rows,
    )
    fill_sheet(
        wb.create_sheet(),
        "التأخير الصباحي",
        [
            "الكود",
            "اسم الموظف",
            "الرقم الوطني",
            "الوحدة التنظيمية",
            "التاريخ",
            "أول دخول",
            "دقائق التأخير",
            "مغطى بإجازة ساعية (دقيقة)",
            "صافي خصم اليوم (دقيقة)",
            "الحالة",
            "ملاحظات",
        ],
        late_rows,
    )
    fill_sheet(
        wb.create_sheet(),
        "الانصراف المبكر",
        [
            "الكود",
            "اسم الموظف",
            "الرقم الوطني",
            "الوحدة التنظيمية",
            "التاريخ",
            "آخر خروج",
            "دقائق الانصراف المبكر",
            "مغطى بإجازة ساعية (دقيقة)",
            "صافي خصم اليوم (دقيقة)",
            "الحالة",
            "ملاحظات",
        ],
        early_rows,
    )
    return workbook_bytes(wb)


async def no_punch_72h(
    db: AsyncSession,
    governorate_code: str | None = None,
    org_unit_id: int | None = None,
    actor: User | None = None,
) -> list[dict]:
    """الموظفون على رأس عملهم وغير المعفيين بلا بصمة خلال 72 ساعة (باستعلامات مجمّعة بلا N+1)."""
    now = datetime.now(timezone.utc)
    window_start = now - timedelta(hours=72)
    window_date = window_start.date()

    scope = await get_scope(db, actor) if actor is not None else None

    emp_q = select(Employee).where(
        Employee.termination_date.is_(None),
        _on_duty_clause(),
        Employee.is_biometric_exempt.is_not(True),
    )
    if scope is not None:
        emp_q = emp_q.where(scope.employee_filter())
    if governorate_code:
        emp_q = emp_q.where(Employee.governorate_code == governorate_code)
    if org_unit_id is not None:
        emp_q = emp_q.where(Employee.org_unit_id == org_unit_id)
    employees = list((await db.scalars(emp_q)).all())
    if not employees:
        return []

    emp_ids = [e.id for e in employees]
    last_punch_map: dict[int, date] = {}
    justified_ids: set[int] = set()

    # تجميع الاستعلامات بدفعات 2000 موظف (3 استعلامات فقط بدل آلاف الاستعلامات)
    for i in range(0, len(emp_ids), 2000):
        chunk = emp_ids[i:i + 2000]
        punch_rows = (
            await db.execute(
                select(
                    AttendanceRecord.employee_id,
                    func.max(AttendanceRecord.attendance_date),
                )
                .where(
                    AttendanceRecord.employee_id.in_(chunk),
                    AttendanceRecord.first_in.is_not(None),
                )
                .group_by(AttendanceRecord.employee_id)
            )
        ).all()
        for eid, max_d in punch_rows:
            if max_d is not None:
                last_punch_map[eid] = max_d

        just_rows = (
            await db.scalars(
                select(LeaveRequest.employee_id)
                .where(
                    LeaveRequest.employee_id.in_(chunk),
                    LeaveRequest.status.in_(
                        ("APPROVED", "AWAITING_PAPER", "PENDING_MANAGER_APPROVAL", "PENDING_HR_APPROVAL")
                    ),
                    LeaveRequest.end_date >= window_date,
                )
                .distinct()
            )
        ).all()
        justified_ids.update(just_rows)

    result: list[dict] = []
    for emp in employees:
        if emp.id in justified_ids:
            continue
        last_punch = last_punch_map.get(emp.id)
        last_dt = (
            datetime.combine(last_punch, datetime.min.time()).replace(tzinfo=timezone.utc)
            if last_punch
            else None
        )
        if last_dt is not None and last_dt >= window_start:
            continue

        hours_since = (
            round((now - last_dt).total_seconds() / 3600, 1) if last_dt else None
        )
        result.append(
            {
                "employee_id": emp.id,
                "full_name_spaced": emp.full_name_spaced,
                "employee_code": emp.employee_code,
                "governorate_code": emp.governorate_code,
                "org_unit_id": emp.org_unit_id,
                "biometric_code": emp.biometric_code,
                "last_punch_at": last_dt,
                "hours_since_last_punch": hours_since,
            }
        )
    return result