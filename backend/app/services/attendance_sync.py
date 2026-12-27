"""
Attendance Platform API sync service (Read-only GET /api/v1/attendance).
"""
from __future__ import annotations

import asyncio
import logging
import re
import ssl
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx
from fastapi import HTTPException
from sqlalchemy import func, literal_column, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.text import norm_search, to_ascii_digits
from app.models import Employee
from app.models.attendance import AttendanceRecord, AttendanceSyncLog, BiometricDevice
from app.services.attendance import _parse_time, evaluate_attendance

logger = logging.getLogger(__name__)
_API_TZ = ZoneInfo("Asia/Riyadh")

# كلمات مفتاحية (مطبّعة بـ norm_search) تدل على أن الموظف لم يعد يُتابع حضوره
_INACTIVE_KEYWORDS = (
    "منتهي",
    "انهاء",
    "انتهاء",
    "مستقيل",
    "استقال",
    "منقول",
    "نقل",
    "تقاعد",
    "متقاعد",
    "مفصول",
    "فصل",
    "وفاه",
    "متوفي",
    "ايقاف",
    "موقوف",
    "مجمد",
)


def _norm_national_id(val: str | None) -> str | None:
    if not val:
        return None
    digits = re.sub(r"\D+", "", to_ascii_digits(str(val).strip()))
    if len(digits) == 10:
        return "0" + digits
    return digits if len(digits) == 11 else (digits or None)


def _compact_ar(name: str | None) -> str:
    """تطبيع عربي وإزالة كل المسافات لمعالجة الأسماء المركبة الملتصقة مثل محمدضياء."""
    return norm_search(name or "").replace(" ", "")


def _is_trackable_on_date(emp: Employee, att_date: date) -> bool:
    """
    إذا كان للموظف termination_date يُتابع فقط حتى ذلك التاريخ.
    وإلا يُستبعد فقط إذا كانت حالته الوظيفية تدل على استقالة/إنهاء عقد/نقل/تقاعد...
    """
    if emp.termination_date is not None:
        return att_date <= emp.termination_date

    norm_st = norm_search(emp.employment_status or "")
    if norm_st and any(kw in norm_st for kw in _INACTIVE_KEYWORDS):
        return False

    return True


async def _fetch_all_pages(
    base_url: str,
    token: str,
    date_from: date,
    date_to: date,
    department_id: int | None = None,
    direct_only: bool = False,
) -> list[dict]:
    clean_base = base_url.rstrip("/")
    url = (
        clean_base
        if clean_base.endswith("/api/v1/attendance")
        else clean_base + "/api/v1/attendance"
    )
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json",
    }
    base_params: dict[str, str | int] = {
        "date_from": date_from.isoformat(),
        "date_to": date_to.isoformat(),
        "per_page": 100,
    }
    if department_id is not None:
        base_params["department_id"] = department_id
        if direct_only:
            base_params["direct_only"] = "true"

    verify_opt: ssl.SSLContext | bool = (
        ssl.create_default_context() if settings.attendance_api_verify_ssl else False
    )

    all_rows: list[dict] = []
    page: int | None = 1

    async with httpx.AsyncClient(timeout=30.0, verify=verify_opt) as client:
        while page is not None:
            params = {**base_params, "page": page}
            payload = None

            for attempt in range(1, 4):
                try:
                    resp = await client.get(url, headers=headers, params=params)
                except httpx.RequestError as exc:
                    if attempt == 3:
                        raise RuntimeError(
                            f"فشل الاتصال بخدمة البصامة: {type(exc).__name__} ({exc})"
                        ) from exc
                    await asyncio.sleep(attempt)
                    continue

                if resp.status_code == 200:
                    payload = resp.json()
                    break

                if resp.status_code == 429 and attempt < 3:
                    retry_after = max(1, int(resp.headers.get("Retry-After", "2")))
                    await asyncio.sleep(min(retry_after, 60))
                    continue

                if resp.status_code in (500, 503) and attempt < 3:
                    await asyncio.sleep(attempt * 2)
                    continue

                if resp.status_code == 401:
                    raise RuntimeError("فشل المصادقة (401): مفتاح Attendance API غير صالح أو منتهٍ")
                if resp.status_code == 403:
                    raise RuntimeError("غير مصرح (403): الحساب غير مؤهل أو المنحة متوقفة")
                if resp.status_code == 422:
                    raise RuntimeError(f"معاملات الطلب غير صالحة (422): {resp.text[:300]}")

                raise RuntimeError(f"أعادت خدمة البصامة خطأ HTTP {resp.status_code}")

            if payload is None:
                break

            all_rows.extend(payload.get("data") or [])
            pagination = payload.get("pagination") or {}
            page = pagination.get("next_page") if pagination.get("has_more") else None

    return all_rows


async def sync_from_platform_api(
    db: AsyncSession,
    date_from: date | None = None,
    date_to: date | None = None,
    department_id: int | None = None,
    direct_only: bool = False,
    device_id: int | None = None,
) -> dict:
    token = settings.attendance_api_token
    if not token:
        raise HTTPException(status_code=400, detail="لم يتم ضبط ATTENDANCE_API_TOKEN في الإعدادات")

    today_api = datetime.now(_API_TZ).date()
    d_to = min(date_to or today_api, today_api)
    d_from = date_from or (d_to - timedelta(days=max(0, settings.attendance_sync_lookback_days)))
    if d_from > d_to:
        raise HTTPException(status_code=422, detail="تاريخ البداية يجب أن يسبق أو يساوي تاريخ النهاية")

    eff_dept_id = department_id if department_id is not None else settings.attendance_api_department_id
    eff_direct = direct_only if department_id is not None else settings.attendance_api_direct_only
    if eff_direct and eff_dept_id is None:
        raise HTTPException(status_code=422, detail="تفعيل direct_only يتطلب تحديد department_id")

    sync_log = AttendanceSyncLog(device_id=device_id, sync_source="PLATFORM_API")
    db.add(sync_log)
    await db.flush()

    try:
        rows = await _fetch_all_pages(
            base_url=settings.attendance_api_base_url,
            token=token,
            date_from=d_from,
            date_to=d_to,
            department_id=eff_dept_id,
            direct_only=eff_direct,
        )
    except Exception as exc:
        sync_log.error_details = str(exc)
        sync_log.finished_at = datetime.now(timezone.utc)
        if device_id:
            dev = await db.get(BiometricDevice, device_id)
            if dev:
                dev.last_sync_at = sync_log.finished_at
                dev.last_sync_status = "FAILED"
        await db.commit()
        raise HTTPException(status_code=502, detail=str(exc))

    # فهرسة الموظفين في الذاكرة لمطابقة دقيقة وسريعة
    employees = (await db.scalars(select(Employee))).all()
    by_nat: dict[str, Employee] = {}
    by_bio: dict[str, Employee] = {}
    by_compact_name: dict[str, list[Employee]] = {}
    norm_name_list: list[tuple[str, Employee]] = []

    for e in employees:
        nid = _norm_national_id(e.national_id)
        if nid:
            by_nat[nid] = e
        if e.biometric_code:
            by_bio[e.biometric_code.strip()] = e
        comp = _compact_ar(e.full_name_spaced)
        if comp:
            by_compact_name.setdefault(comp, []).append(e)
        norm_full = norm_search(e.full_name_spaced or "")
        if norm_full:
            norm_name_list.append((norm_full, e))

    def match_by_name(raw_name: str | None) -> Employee | None:
        if not raw_name:
            return None
        # 1) تطابق تام بعد التطبيع وإزالة المسافات (يعالج محمدضياء / عبدالحميد)
        comp = _compact_ar(raw_name)
        exact = by_compact_name.get(comp, [])
        if len(exact) == 1:
            return exact[0]
        # 2) تطابق الكلمات (إذا كان الاسم ثلاثياً فقط مقابل رباعي في النظام)
        words = norm_search(raw_name).split()
        if len(words) >= 2:
            candidates = [e for n_full, e in norm_name_list if all(w in n_full for w in words)]
            if len(candidates) == 1:
                return candidates[0]
        return None

    records_inserted = 0
    records_duplicated = 0
    records_skipped_inactive = 0
    unmapped_count = 0
    dates_to_evaluate: set[tuple[int, date]] = set()

    # إزالة أي تكرار لنفس الموظف واليوم قد ينتج عن تغيّر البيانات بين صفحات الـ API
    deduped_rows: dict[tuple[str, str], dict] = {}
    for r in rows:
        deduped_rows[(str(r["employee_id"]), r["date"])] = r
    rows = list(deduped_rows.values())

    for row in rows:
        platform_emp_id = str(row["employee_id"])
        emp_name = (row.get("employee_name") or "").strip() or None
        nat_norm = _norm_national_id(row.get("national_number"))
        att_date = date.fromisoformat(row["date"])

        # المطابقة: الرقم الوطني -> biometric_code (بـ employee_id فقط) -> الاسم المطبّع
        emp: Employee | None = None
        if nat_norm:
            emp = by_nat.get(nat_norm)
        if emp is None:
            emp = by_bio.get(platform_emp_id)
        if emp is None:
            emp = match_by_name(emp_name)

        # حفظ معرف البصامة الثابت (employee_id) تلقائياً للمطابقة الفورية مستقبلاً
        if emp is not None and not emp.biometric_code and platform_emp_id not in by_bio:
            emp.biometric_code = platform_emp_id
            by_bio[platform_emp_id] = emp

        # بوابة استبعاد غير النشطين (استقالة / إنهاء عقد / نقل)
        if emp is not None and not _is_trackable_on_date(emp, att_date):
            records_skipped_inactive += 1
            continue

        first_in = _parse_time(row.get("first_in"))
        last_out = _parse_time(row.get("last_out"))
        platform_status = row.get("status")
        dept_id = row.get("department_id")
        dept_name = (row.get("department_name") or "").strip()
        platform_dir = (
            f"{dept_name} (#{dept_id})" if (dept_name and dept_id) else (dept_name or None)
        )

        stmt = pg_insert(AttendanceRecord).values(
            biometric_user_id=platform_emp_id,
            biometric_employee_name=emp_name,
            attendance_date=att_date,
            first_in=first_in,
            last_out=last_out,
            platform_status=platform_status,
            platform_directorate=platform_dir,
            employee_id=emp.id if emp else None,
            final_system_status="UNMAPPED_USER" if emp is None else None,
            source_type="PLATFORM_SYNC",
        )
        stmt = stmt.on_conflict_do_update(
            constraint="uq_att_user_date",
            set_={
                "biometric_employee_name": stmt.excluded.biometric_employee_name,
                "first_in": stmt.excluded.first_in,
                "last_out": stmt.excluded.last_out,
                "platform_status": stmt.excluded.platform_status,
                "platform_directorate": stmt.excluded.platform_directorate,
                "employee_id": func.coalesce(
                    AttendanceRecord.employee_id, stmt.excluded.employee_id
                ),
            },
        ).returning(literal_column("(xmax = 0)").label("is_insert"))

        is_insert = await db.scalar(stmt)
        if is_insert:
            records_inserted += 1
        else:
            records_duplicated += 1

        if emp is None:
            unmapped_count += 1
        else:
            dates_to_evaluate.add((emp.id, att_date))

    sync_log.records_fetched = len(rows)
    sync_log.records_inserted = records_inserted
    sync_log.records_duplicated = records_duplicated
    sync_log.unmapped_users_count = unmapped_count
    sync_log.finished_at = datetime.now(timezone.utc)

    if device_id:
        dev = await db.get(BiometricDevice, device_id)
        if dev:
            dev.last_sync_at = sync_log.finished_at
            dev.last_sync_status = "OK"

    await db.commit()

    for emp_id, att_d in dates_to_evaluate:
        await evaluate_attendance(db, emp_id, att_d)

    return {
        "sync_log_id": sync_log.id,
        "date_from": d_from.isoformat(),
        "date_to": d_to.isoformat(),
        "records_fetched": len(rows),
        "records_inserted": records_inserted,
        "records_updated": records_duplicated,
        "records_skipped_inactive": records_skipped_inactive,
        "unmapped_users_count": unmapped_count,
    }