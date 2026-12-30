import tempfile
from datetime import date
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models import User
from app.models.attendance import AttendanceSyncLog
from app.schemas.attendance import (
    AttendanceImportResult,
    AttendanceRecordRead,
    AttendanceReEvaluateResult,
    AttendanceReview,
    AttendanceSyncLogRead,
    BiometricDeviceCreate,
    BiometricDeviceRead,
    BiometricDeviceUpdate,
)
from app.services import attendance as svc
from app.services.attendance_sync import sync_from_platform_api

router = APIRouter(prefix="/attendance", tags=["attendance"])

hr_or_admin = require_roles("CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR")
admin_only = require_roles("CENTRAL_ADMIN", "CENTRAL_HR")


# ---------------------------------------------------------------------------
# EMPLOYEE SELF-SERVICE ATTENDANCE (تقرير البصمة الشخصي للموظف من الـ API)
# ---------------------------------------------------------------------------

@router.get("/me")
async def my_attendance(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.employee_id is None:
        raise HTTPException(status_code=404, detail="حسابك غير مرتبط بسجل موظف")

    today = date.today()
    d_from = date_from or today.replace(day=1)
    d_to = date_to or today
    if d_from > d_to:
        raise HTTPException(status_code=422, detail="تاريخ البداية يجب أن يسبق تاريخ النهاية")

    records = await svc.list_records(
        db,
        date_from=d_from,
        date_to=d_to,
        employee_id=user.employee_id,
        limit=100,
        offset=0,
    )

    last_sync = await db.scalar(
        select(AttendanceSyncLog.finished_at)
        .where(AttendanceSyncLog.sync_source == "PLATFORM_API")
        .order_by(AttendanceSyncLog.id.desc())
        .limit(1)
    )

    present = absent = late_cnt = early_cnt = missing_cnt = leave_cnt = mission_cnt = 0
    total_late = total_early = 0
    for r in records:
        st = r.final_system_status or ""
        if st in ("PRESENT", "LATE", "EARLY_LEAVE", "LATE_AND_EARLY"):
            present += 1
        elif st == "ABSENT":
            absent += 1
        elif st == "MISSING_PUNCH":
            missing_cnt += 1
        elif st == "ON_LEAVE":
            leave_cnt += 1
        elif st == "ON_MISSION":
            mission_cnt += 1
        if r.late_minutes > 0:
            late_cnt += 1
            total_late += r.late_minutes
        if r.early_leave_minutes > 0:
            early_cnt += 1
            total_early += r.early_leave_minutes

    return {
        "date_from": d_from.isoformat(),
        "date_to": d_to.isoformat(),
        "last_api_sync_at": last_sync,
        "summary": {
            "total_records": len(records),
            "present_days": present,
            "absent_days": absent,
            "late_count": late_cnt,
            "total_late_minutes": total_late,
            "early_leave_count": early_cnt,
            "total_early_leave_minutes": total_early,
            "missing_punch_count": missing_cnt,
            "on_leave_days": leave_cnt,
            "on_mission_days": mission_cnt,
        },
        "records": [AttendanceRecordRead.model_validate(r) for r in records],
    }


@router.get("/me/report.xlsx")
async def my_attendance_report_xlsx(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.employee_id is None:
        raise HTTPException(status_code=404, detail="حسابك غير مرتبط بسجل موظف")

    today = date.today()
    d_from = date_from or today.replace(day=1)
    d_to = date_to or today
    if d_from > d_to:
        raise HTTPException(status_code=422, detail="تاريخ البداية يجب أن يسبق تاريخ النهاية")

    content = await svc.build_attendance_report(
        db,
        date_from=d_from,
        date_to=d_to,
        employee_id=user.employee_id,
    )
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f"attachment; filename=my_attendance_{d_from}_{d_to}.xlsx"
        },
    )


# ---------------------------------------------------------------------------
# BIOMETRIC DEVICES
# ---------------------------------------------------------------------------

@router.get("/devices", response_model=list[BiometricDeviceRead])
async def list_devices(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(hr_or_admin),
):
    return await svc.list_devices(db)


@router.post("/devices", response_model=BiometricDeviceRead, status_code=201)
async def create_device(
    data: BiometricDeviceCreate,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(admin_only),
):
    return await svc.create_device(
        db, actor, data.device_name, data.platform_url, data.org_unit_id
    )


@router.patch("/devices/{device_id}", response_model=BiometricDeviceRead)
async def update_device(
    device_id: int,
    data: BiometricDeviceUpdate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    return await svc.update_device(
        db,
        device_id,
        **{k: v for k, v in data.model_dump(exclude_none=True).items()},
    )


@router.delete("/devices/{device_id}", status_code=204)
async def delete_device(
    device_id: int,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    await svc.delete_device(db, device_id)


# ---------------------------------------------------------------------------
# IMPORT
# ---------------------------------------------------------------------------

@router.post("/import", response_model=AttendanceImportResult, status_code=201)
async def import_file(
    file: UploadFile = File(...),
    device_id: int | None = Form(default=None),
    sheet_name: str | None = Form(default=None),
    header_row: int = Form(default=1),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    suffix = Path(file.filename or "data.xlsx").suffix.lower()
    if suffix not in {".xlsx", ".csv"}:
        raise HTTPException(status_code=422, detail="نوع الملف غير مدعوم، استخدم xlsx أو csv")

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        MAX_IMPORT_BYTES = 15 * 1024 * 1024
        content = await file.read(MAX_IMPORT_BYTES + 1)
        if len(content) > MAX_IMPORT_BYTES:
            raise HTTPException(status_code=413, detail="حجم الملف يتجاوز 15 ميغابايت")
        tmp.write(content)
        tmp_path = Path(tmp.name)

    try:
        outcome = await svc.import_attendance_file(
            db, actor, tmp_path, device_id, sheet_name, header_row
        )
    finally:
        tmp_path.unlink(missing_ok=True)

    log = outcome.sync_log
    return AttendanceImportResult(
        import_job_id=log.id,
        records_fetched=log.records_fetched,
        records_inserted=log.records_inserted,
        records_duplicated=log.records_duplicated,
        unmapped_users=outcome.unmapped,
        errors=outcome.errors,
    )


# ---------------------------------------------------------------------------
# RECORDS
# ---------------------------------------------------------------------------

@router.get("/records", response_model=list[AttendanceRecordRead])
async def list_records(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    employee_id: int | None = Query(default=None),
    status: str | None = Query(default=None),
    limit: int = Query(default=200, le=1000),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await svc.list_records(
        db, date_from, date_to, employee_id, status, limit, offset, actor=actor
    )


@router.get("/records/{record_id}", response_model=AttendanceRecordRead)
async def get_record(
    record_id: int,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await svc.get_record(db, record_id, actor=actor)


@router.post("/records/{record_id}/review", response_model=AttendanceRecordRead)
async def review_record(
    record_id: int,
    data: AttendanceReview,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await svc.review_record(
        db, actor, record_id, data.final_system_status, data.review_notes
    )


@router.post("/records/{record_id}/re-evaluate", response_model=AttendanceRecordRead)
async def re_evaluate_record(
    record_id: int,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    rec = await svc.get_record(db, record_id, actor=actor)
    if rec.employee_id is None:
        raise HTTPException(status_code=422, detail="السجل غير مرتبط بموظف")
    return await svc.evaluate_attendance(db, rec.employee_id, rec.attendance_date)


# ---------------------------------------------------------------------------
# BATCH RE-EVALUATE
# ---------------------------------------------------------------------------

@router.post("/re-evaluate", response_model=AttendanceReEvaluateResult)
async def re_evaluate_range(
    date_from: date = Query(...),
    date_to: date = Query(...),
    employee_id: int | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    if date_to < date_from:
        raise HTTPException(status_code=422, detail="تاريخ النهاية قبل تاريخ البداية")
    result = await svc.re_evaluate_range(db, date_from, date_to, employee_id)
    return AttendanceReEvaluateResult(**result)


# ---------------------------------------------------------------------------
# SYNC LOGS
# ---------------------------------------------------------------------------

@router.get("/sync-logs", response_model=list[AttendanceSyncLogRead])
async def list_sync_logs(
    device_id: int | None = Query(default=None),
    limit: int = Query(default=50, le=200),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(hr_or_admin),
):
    q = select(AttendanceSyncLog).order_by(AttendanceSyncLog.id.desc()).limit(limit)
    if device_id:
        q = q.where(AttendanceSyncLog.device_id == device_id)
    rows = await db.scalars(q)
    return rows.all()


# ---------------------------------------------------------------------------
# REPORT EXPORTS
# ---------------------------------------------------------------------------

@router.get("/report.xlsx")
async def attendance_report(
    date_from: date = Query(...),
    date_to: date = Query(...),
    governorate_code: str | None = Query(default=None),
    org_unit_id: int | None = Query(default=None),
    employee_id: int | None = Query(default=None),
    status: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    content = await svc.build_attendance_report(
        db,
        date_from,
        date_to,
        governorate_code,
        org_unit_id,
        employee_id,
        status,
        actor=actor,
    )
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f"attachment; filename=attendance_{date_from}_{date_to}.xlsx"
        },
    )


@router.get("/reports/violations.xlsx")
async def attendance_violations_report(
    date_from: date = Query(...),
    date_to: date = Query(...),
    governorate_code: str | None = Query(default=None),
    org_unit_id: int | None = Query(default=None),
    employee_id: int | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    content = await svc.build_violations_report(
        db,
        date_from=date_from,
        date_to=date_to,
        governorate_code=governorate_code,
        org_unit_id=org_unit_id,
        employee_id=employee_id,
        actor=actor,
    )
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": (
                f"attachment; filename=attendance_violations_{date_from}_{date_to}.xlsx"
            )
        },
    )


# ---------------------------------------------------------------------------
# 72H NO-PUNCH ALERT
# ---------------------------------------------------------------------------

@router.get("/alerts/no-punch-72h")
async def no_punch_72h_alert(
    governorate_code: str | None = Query(default=None),
    org_unit_id: int | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await svc.no_punch_72h(db, governorate_code, org_unit_id, actor=actor)


@router.post("/sync")
async def sync_platform_attendance(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    department_id: int | None = Query(default=None),
    direct_only: bool = Query(default=False),
    device_id: int | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    return await sync_from_platform_api(
        db,
        date_from=date_from,
        date_to=date_to,
        department_id=department_id,
        direct_only=direct_only,
        device_id=device_id,
    )