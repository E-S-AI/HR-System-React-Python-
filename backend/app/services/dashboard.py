from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import (
    AppointmentCategory,
    Employee,
    EmployeeChangeLog,
    Governorate,
    ImportJob,
    LeaveRequest,
    LeaveType,
    OrgUnit,
    User,
)
from app.schemas.dashboard import (
    AlertsCenter,
    DashboardSummary,
    DistributionItem,
    ExpiringAssignmentItem,
    ExpiringLeaveItem,
    GovernorateStatusRow,
    GovernorateTrackingRow,
    LeaveKPIs,
    LockedUserItem,
    NoPunch72hItem,
    PendingLeaveBrief,
    RecentImportBrief,
    StatusChangeEventItem,
    StatusTrackingSummary,
    WorkforceKPIs,
)
from app.services.scope import get_scope
from app.services.users import is_admin


async def get_dashboard_summary(db: AsyncSession, actor: User) -> DashboardSummary:
    scope = await get_scope(db, actor)
    emp_conds = [scope.employee_filter()] if scope is not None else []

    today = date.today()
    now_utc = datetime.now(timezone.utc)
    in_12h = now_utc + timedelta(hours=12)
    in_15d = today + timedelta(days=15)

    # 1. مؤشرات القوة العاملة باستعلام واحد مجمّع
    has_acc_expr = exists().where(User.employee_id == Employee.id)
    wf_row = (
        await db.execute(
            select(
                func.count(Employee.id).label("total"),
                func.count(Employee.id)
                .filter(Employee.termination_date.is_(None))
                .label("active"),
                func.count(Employee.id)
                .filter(Employee.termination_date.is_not(None))
                .label("terminated"),
                func.count(Employee.id)
                .filter(Employee.permanent_or_contract == "مثبت")
                .label("permanent"),
                func.count(Employee.id)
                .filter(Employee.permanent_or_contract == "متعاقد")
                .label("contract"),
                func.count(Employee.id)
                .filter(
                    Employee.employee_code.is_(None),
                    Employee.termination_date.is_(None),
                )
                .label("missing_code"),
                func.count(Employee.id)
                .filter(
                    Employee.biometric_code.is_(None),
                    Employee.termination_date.is_(None),
                )
                .label("missing_bio"),
                func.count(Employee.id).filter(has_acc_expr).label("with_acc"),
            ).where(*emp_conds)
        )
    ).one()

    workforce = WorkforceKPIs(
        total_employees=wf_row.total,
        active_employees=wf_row.active,
        terminated_employees=wf_row.terminated,
        permanent_count=wf_row.permanent,
        contract_count=wf_row.contract,
        missing_code_count=wf_row.missing_code,
        missing_biometric_count=wf_row.missing_bio,
        with_account_count=wf_row.with_acc,
    )

    # 2. مؤشرات الإجازات والمهمات اللحظية
    lv_stmt = (
        select(
            func.count(LeaveRequest.id)
            .filter(LeaveRequest.status == "PENDING_HR_APPROVAL")
            .label("pending_hr"),
            func.count(LeaveRequest.id)
            .filter(LeaveRequest.status == "AWAITING_PAPER")
            .label("awaiting_paper"),
            func.count(LeaveRequest.id)
            .filter(
                LeaveRequest.status == "AWAITING_PAPER",
                LeaveRequest.attachment_deadline_at.is_not(None),
                LeaveRequest.attachment_deadline_at > now_utc,
                LeaveRequest.attachment_deadline_at <= in_12h,
            )
            .label("expiring_12h"),
            func.count(LeaveRequest.id)
            .filter(
                LeaveRequest.status == "APPROVED",
                LeaveType.code != "MISSION",
                LeaveRequest.start_date <= today,
                LeaveRequest.end_date >= today,
            )
            .label("on_leave_today"),
            func.count(LeaveRequest.id)
            .filter(
                LeaveRequest.status == "APPROVED",
                LeaveType.code == "MISSION",
                LeaveRequest.start_date <= today,
                LeaveRequest.end_date >= today,
            )
            .label("on_mission_today"),
        )
        .select_from(LeaveRequest)
        .join(LeaveType, LeaveType.id == LeaveRequest.leave_type_id)
        .join(Employee, Employee.id == LeaveRequest.employee_id)
        .where(*emp_conds)
    )
    lv_row = (await db.execute(lv_stmt)).one()

    leaves = LeaveKPIs(
        pending_hr_approval=lv_row.pending_hr,
        awaiting_paper=lv_row.awaiting_paper,
        expiring_within_12h=lv_row.expiring_12h,
        on_leave_today=lv_row.on_leave_today,
        on_mission_today=lv_row.on_mission_today,
    )

    # 3. صندوق التنبيهات: أ) التكليفات التي تنتهي خلال 15 يوماً
    exp_assign_rows = (
        await db.execute(
            select(
                Employee.id,
                Employee.full_name_spaced,
                Employee.employee_code,
                Employee.governorate_code,
                Employee.assignment_end_date,
            )
            .where(
                *emp_conds,
                Employee.termination_date.is_(None),
                Employee.assignment_end_date.is_not(None),
                Employee.assignment_end_date >= today,
                Employee.assignment_end_date <= in_15d,
            )
            .order_by(Employee.assignment_end_date.asc())
            .limit(20)
        )
    ).all()

    expiring_assignments = [
        ExpiringAssignmentItem(
            employee_id=r.id,
            full_name_spaced=r.full_name_spaced,
            employee_code=r.employee_code,
            governorate_code=r.governorate_code,
            assignment_end_date=r.assignment_end_date,
            days_remaining=(r.assignment_end_date - today).days,
        )
        for r in exp_assign_rows
    ]

    # 3. ب) الحسابات المقفلة حالياً
    locked_stmt = (
        select(
            User.id,
            User.phone_number,
            User.employee_id,
            Employee.full_name_spaced,
            User.locked_until,
        )
        .outerjoin(Employee, Employee.id == User.employee_id)
        .where(User.locked_until.is_not(None), User.locked_until > now_utc)
        .order_by(User.locked_until.desc())
        .limit(20)
    )
    if scope is not None:
        locked_stmt = locked_stmt.where(scope.employee_filter())
    locked_rows = (await db.execute(locked_stmt)).all()

    locked_users = [
        LockedUserItem(
            user_id=r.id,
            phone_number=r.phone_number,
            employee_id=r.employee_id,
            employee_name=r.full_name_spaced,
            locked_until=r.locked_until,
        )
        for r in locked_rows
    ]

    # 3. ج) طلبات الإجازة التي تقترب من الرفض الآلي (أقل من 12 ساعة)
    exp_leave_rows = (
        await db.execute(
            select(
                LeaveRequest.id,
                LeaveRequest.employee_id,
                Employee.full_name_spaced,
                LeaveType.name_ar,
                LeaveRequest.attachment_deadline_at,
            )
            .join(Employee, Employee.id == LeaveRequest.employee_id)
            .join(LeaveType, LeaveType.id == LeaveRequest.leave_type_id)
            .where(
                *emp_conds,
                LeaveRequest.status == "AWAITING_PAPER",
                LeaveRequest.attachment_deadline_at.is_not(None),
                LeaveRequest.attachment_deadline_at > now_utc,
                LeaveRequest.attachment_deadline_at <= in_12h,
            )
            .order_by(LeaveRequest.attachment_deadline_at.asc())
            .limit(20)
        )
    ).all()

    expiring_leaves_12h = [
        ExpiringLeaveItem(
            request_id=r.id,
            employee_id=r.employee_id,
            employee_name=r.full_name_spaced,
            leave_type_name_ar=r.name_ar,
            attachment_deadline_at=r.attachment_deadline_at,
            hours_remaining=round(
                (r.attachment_deadline_at - now_utc).total_seconds() / 3600, 1
            ),
        )
        for r in exp_leave_rows
    ]

    # 4. التوزيع الجغرافي حسب المحافظات الـ 14
    gov_rows = (
        await db.execute(
            select(
                Governorate.governorate_code,
                Governorate.governorate_name_ar,
                func.count(Employee.id).label("cnt"),
            )
            .outerjoin(
                Employee,
                (Employee.governorate_code == Governorate.governorate_code)
                & (Employee.termination_date.is_(None)),
            )
            .where(*(emp_conds if scope is not None else []))
            .group_by(
                Governorate.id,
                Governorate.governorate_code,
                Governorate.governorate_name_ar,
            )
            .order_by(func.count(Employee.id).desc(), Governorate.id)
        )
    ).all()

    by_governorate = [
        DistributionItem(
            code=r.governorate_code, label_ar=r.governorate_name_ar, count=r.cnt
        )
        for r in gov_rows
    ]

    # 5. التوزيع حسب فئات التعيين الـ 6
    cat_rows = (
        await db.execute(
            select(
                AppointmentCategory.category_code,
                AppointmentCategory.category_label_ar,
                func.count(Employee.id).label("cnt"),
            )
            .outerjoin(
                Employee,
                (Employee.appointment_category_code == AppointmentCategory.category_code)
                & (Employee.termination_date.is_(None)),
            )
            .where(*(emp_conds if scope is not None else []))
            .group_by(
                AppointmentCategory.id,
                AppointmentCategory.category_code,
                AppointmentCategory.category_label_ar,
            )
            .order_by(AppointmentCategory.id)
        )
    ).all()

    by_category = [
        DistributionItem(
            code=r.category_code, label_ar=r.category_label_ar, count=r.cnt
        )
        for r in cat_rows
    ]

    # 6. أحدث 10 طلبات مرفوعة الورقة وبانتظار قرار HR
    pending_rows = (
        await db.execute(
            select(
                LeaveRequest.id,
                LeaveRequest.employee_id,
                Employee.full_name_spaced,
                Employee.employee_code,
                Employee.governorate_code,
                LeaveType.code,
                LeaveType.name_ar,
                LeaveRequest.start_date,
                LeaveRequest.end_date,
                LeaveRequest.duration_days,
                LeaveRequest.duration_minutes,
                LeaveRequest.attachment_uploaded_at,
            )
            .join(Employee, Employee.id == LeaveRequest.employee_id)
            .join(LeaveType, LeaveType.id == LeaveRequest.leave_type_id)
            .where(*emp_conds, LeaveRequest.status == "PENDING_HR_APPROVAL")
            .order_by(LeaveRequest.attachment_uploaded_at.asc())
            .limit(10)
        )
    ).all()

    recent_pending_leaves = [
        PendingLeaveBrief(
            request_id=r.id,
            employee_id=r.employee_id,
            employee_name=r.full_name_spaced,
            employee_code=r.employee_code,
            governorate_code=r.governorate_code,
            leave_type_code=r.code,
            leave_type_name_ar=r.name_ar,
            start_date=r.start_date,
            end_date=r.end_date,
            duration_days=float(r.duration_days),
            duration_minutes=r.duration_minutes,
            attachment_uploaded_at=r.attachment_uploaded_at,
        )
        for r in pending_rows
    ]

    # 7. أحدث 5 عمليات استيراد Excel
    imp_stmt = select(ImportJob).order_by(ImportJob.id.desc()).limit(5)
    if not is_admin(actor):
        imp_stmt = imp_stmt.where(ImportJob.created_by_user_id == actor.id)
    imp_rows = (await db.scalars(imp_stmt)).all()

    recent_imports = [
        RecentImportBrief(
            job_id=j.id,
            original_file_name=j.original_file_name,
            status=j.status,
            total_rows=j.total_rows,
            valid_new_rows=j.valid_new_rows,
            error_rows=j.error_rows,
            created_at=j.created_at,
        )
        for j in imp_rows
    ]

    # 8. موظفون بلا بصمة خلال 72 ساعة وبلا مبرر
    from app.services.attendance import no_punch_72h as svc_no_punch_72h

    no_punch_gov = None
    no_punch_org = None
    try:
        no_punch = await svc_no_punch_72h(db, no_punch_gov, no_punch_org)
    except Exception:
        no_punch = []
    if scope is not None:
        no_punch = [
            i
            for i in no_punch
            if i["governorate_code"] in scope.governorates
            or (i.get("org_unit_id") in scope.org_unit_ids)
        ]

    no_punch_72h_items = [
        NoPunch72hItem(
            employee_id=item["employee_id"],
            full_name_spaced=item["full_name_spaced"],
            employee_code=item["employee_code"],
            governorate_code=item["governorate_code"],
            biometric_code=item["biometric_code"],
            last_punch_at=item["last_punch_at"],
            hours_since_last_punch=item["hours_since_last_punch"],
        )
        for item in no_punch[:20]
    ]

    # 9. التوزيع الشامل لكل الحالات الوظيفية ونوع التعيين ومقارنة المركزية والفرعيات
    status_expr = func.coalesce(
        func.nullif(func.trim(Employee.employment_status), ""), "غير محدد"
    )
    type_expr = func.coalesce(
        func.nullif(func.trim(Employee.permanent_or_contract), ""), "غير محدد"
    )
    is_active_expr = Employee.termination_date.is_(None)

    st_rows = (
        await db.execute(
            select(status_expr.label("st"), func.count(Employee.id).label("cnt"))
            .where(*emp_conds)
            .group_by(status_expr)
            .order_by(func.count(Employee.id).desc())
        )
    ).all()
    by_employment_status = [
        DistributionItem(code=r.st, label_ar=r.st, count=r.cnt) for r in st_rows
    ]

    tp_rows = (
        await db.execute(
            select(type_expr.label("tp"), func.count(Employee.id).label("cnt"))
            .where(*emp_conds)
            .group_by(type_expr)
            .order_by(func.count(Employee.id).desc())
        )
    ).all()
    by_employment_type = [
        DistributionItem(code=r.tp, label_ar=r.tp, count=r.cnt) for r in tp_rows
    ]

    gov_meta = {
        g.governorate_code: g.governorate_name_ar
        for g in (await db.scalars(select(Governorate).order_by(Governorate.id))).all()
    }
    gov_st_rows = (
        await db.execute(
            select(
                Employee.governorate_code,
                status_expr.label("st"),
                type_expr.label("tp"),
                is_active_expr.label("is_active"),
                func.count(Employee.id).label("cnt"),
            )
            .where(*emp_conds)
            .group_by(
                Employee.governorate_code,
                status_expr,
                type_expr,
                is_active_expr,
            )
        )
    ).all()

    gov_agg: dict[str, dict] = {}
    for r in gov_st_rows:
        g = gov_agg.setdefault(
            r.governorate_code,
            {
                "governorate_code": r.governorate_code,
                "governorate_name_ar": gov_meta.get(r.governorate_code, r.governorate_code),
                "total": 0,
                "active": 0,
                "terminated": 0,
                "permanent": 0,
                "contract": 0,
                "status_counts": {},
            },
        )
        g["total"] += r.cnt
        if r.is_active:
            g["active"] += r.cnt
        else:
            g["terminated"] += r.cnt
        if r.tp == "مثبت":
            g["permanent"] += r.cnt
        elif r.tp == "متعاقد":
            g["contract"] += r.cnt
        g["status_counts"][r.st] = g["status_counts"].get(r.st, 0) + r.cnt

    by_governorate_status = [
        GovernorateStatusRow(**v)
        for v in sorted(gov_agg.values(), key=lambda x: x["total"], reverse=True)
    ]

    return DashboardSummary(
        workforce=workforce,
        leaves=leaves,
        alerts=AlertsCenter(
            expiring_assignments=expiring_assignments,
            locked_users=locked_users,
            expiring_leaves_12h=expiring_leaves_12h,
            no_punch_72h_count=len(no_punch),
            no_punch_72h=no_punch_72h_items,
        ),
        by_governorate=by_governorate,
        by_category=by_category,
        by_employment_status=by_employment_status,
        by_employment_type=by_employment_type,
        by_governorate_status=by_governorate_status,
        recent_pending_leaves=recent_pending_leaves,
        recent_imports=recent_imports,
    )


_TRACKED_FIELDS = (
    "employment_status",
    "permanent_or_contract",
    "termination_date",
    "governorate_code",
    "org_unit_id",
    "__created__",
)

_FIELD_LABELS_AR = {
    "employment_status": "الحالة الوظيفية",
    "permanent_or_contract": "التثبيت / التعاقد",
    "termination_date": "تاريخ إنهاء الخدمة",
    "governorate_code": "النقل بين الجهات / المحافظات",
    "org_unit_id": "النقل بين الوحدات التنظيمية",
    "__created__": "إضافة / تعيين جديد",
}


def _collect_subtree_ids(units: list[OrgUnit], root_id: int) -> set[int]:
    children: dict[int | None, list[int]] = {}
    for u in units:
        children.setdefault(u.parent_id, []).append(u.id)
    result = {root_id}
    stack = [root_id]
    while stack:
        cur = stack.pop()
        for child_id in children.get(cur, []):
            if child_id not in result:
                result.add(child_id)
                stack.append(child_id)
    return result


async def get_status_tracking(
    db: AsyncSession,
    actor: User,
    date_from: date | None = None,
    date_to: date | None = None,
    governorate_code: str | None = None,
    org_unit_id: int | None = None,
    field_name: str | None = None,
    status_value: str | None = None,
    limit: int = 200,
) -> StatusTrackingSummary:
    tz = ZoneInfo(settings.timezone)
    today_local = datetime.now(tz).date()
    d_to = date_to or today_local
    d_from = date_from or (d_to - timedelta(days=30))
    if d_from > d_to:
        raise HTTPException(status_code=422, detail="تاريخ البداية يجب أن يسبق تاريخ النهاية")

    start_dt = datetime.combine(d_from, time.min, tzinfo=tz)
    end_dt = datetime.combine(d_to + timedelta(days=1), time.min, tzinfo=tz)

    scope = await get_scope(db, actor)
    all_units = list((await db.scalars(select(OrgUnit))).all())
    unit_names = {u.id: u.name_ar for u in all_units}
    gov_names = {
        g.governorate_code: g.governorate_name_ar
        for g in (await db.scalars(select(Governorate))).all()
    }

    emp_conds = []
    if scope is not None:
        emp_conds.append(scope.employee_filter())
    if governorate_code:
        emp_conds.append(Employee.governorate_code == governorate_code)
    if org_unit_id is not None:
        sub_ids = _collect_subtree_ids(all_units, org_unit_id)
        emp_conds.append(Employee.org_unit_id.in_(sub_ids))

    terminations_by_date_count = (
        await db.scalar(
            select(func.count(Employee.id)).where(
                *emp_conds,
                Employee.termination_date.is_not(None),
                Employee.termination_date >= d_from,
                Employee.termination_date <= d_to,
            )
        )
        or 0
    )

    log_conds = [
        EmployeeChangeLog.changed_at >= start_dt,
        EmployeeChangeLog.changed_at < end_dt,
        EmployeeChangeLog.field_name.in_(_TRACKED_FIELDS),
        *emp_conds,
    ]
    if field_name:
        log_conds.append(EmployeeChangeLog.field_name == field_name)
    if status_value:
        log_conds.append(EmployeeChangeLog.new_value == status_value)

    rows = (
        await db.execute(
            select(
                EmployeeChangeLog,
                Employee.full_name_spaced,
                Employee.employee_code,
                Employee.governorate_code,
                Employee.org_unit_id,
                User.phone_number,
            )
            .join(Employee, Employee.id == EmployeeChangeLog.employee_id)
            .outerjoin(User, User.id == EmployeeChangeLog.changed_by_user_id)
            .where(*log_conds)
            .order_by(EmployeeChangeLog.changed_at.desc(), EmployeeChangeLog.id.desc())
        )
    ).all()

    field_counts: dict[str, int] = {}
    new_status_counts: dict[str, int] = {}
    new_type_counts: dict[str, int] = {}
    gov_track: dict[str, dict] = {}
    events: list[StatusChangeEventItem] = []

    def _humanize(f_name: str, val: str | None) -> str | None:
        if val is None or val == "":
            return None
        if f_name == "governorate_code":
            return gov_names.get(val, val)
        if f_name == "org_unit_id":
            return unit_names.get(int(val), val) if val.isdigit() else val
        return val

    for log, emp_name, emp_code, g_code, ou_id, actor_phone in rows:
        fn = log.field_name
        field_counts[fn] = field_counts.get(fn, 0) + 1

        if fn == "employment_status":
            st_val = (log.new_value or "").strip() or "غير محدد"
            new_status_counts[st_val] = new_status_counts.get(st_val, 0) + 1
        elif fn == "permanent_or_contract":
            tp_val = (log.new_value or "").strip() or "غير محدد"
            new_type_counts[tp_val] = new_type_counts.get(tp_val, 0) + 1

        gt = gov_track.setdefault(
            g_code,
            {
                "governorate_code": g_code,
                "governorate_name_ar": gov_names.get(g_code, g_code),
                "total_changes": 0,
                "status_changes": 0,
                "contract_changes": 0,
                "terminations": 0,
                "new_hires": 0,
                "transfers": 0,
            },
        )
        gt["total_changes"] += 1
        if fn == "employment_status":
            gt["status_changes"] += 1
        elif fn == "permanent_or_contract":
            gt["contract_changes"] += 1
        elif fn == "termination_date" and log.new_value:
            gt["terminations"] += 1
        elif fn == "__created__":
            gt["new_hires"] += 1
        elif fn in ("governorate_code", "org_unit_id"):
            gt["transfers"] += 1

        if len(events) < limit:
            events.append(
                StatusChangeEventItem(
                    log_id=log.id,
                    changed_at=log.changed_at,
                    employee_id=log.employee_id,
                    employee_name=emp_name,
                    employee_code=emp_code,
                    governorate_code=g_code,
                    governorate_name_ar=gov_names.get(g_code, g_code),
                    org_unit_name_ar=unit_names.get(ou_id) if ou_id else None,
                    field_name=fn,
                    field_label_ar=_FIELD_LABELS_AR.get(fn, fn),
                    old_value=_humanize(fn, log.old_value),
                    new_value=_humanize(fn, log.new_value),
                    change_reason=log.change_reason,
                    changed_by_phone=actor_phone,
                )
            )

    return StatusTrackingSummary(
        date_from=d_from,
        date_to=d_to,
        total_changes=len(rows),
        terminations_by_date_count=terminations_by_date_count,
        by_field=[
            DistributionItem(
                code=k, label_ar=_FIELD_LABELS_AR.get(k, k), count=v
            )
            for k, v in sorted(field_counts.items(), key=lambda x: x[1], reverse=True)
        ],
        by_new_status=[
            DistributionItem(code=k, label_ar=k, count=v)
            for k, v in sorted(new_status_counts.items(), key=lambda x: x[1], reverse=True)
        ],
        by_new_contract_type=[
            DistributionItem(code=k, label_ar=k, count=v)
            for k, v in sorted(new_type_counts.items(), key=lambda x: x[1], reverse=True)
        ],
        by_governorate=[
            GovernorateTrackingRow(**v)
            for v in sorted(gov_track.values(), key=lambda x: x["total_changes"], reverse=True)
        ],
        events=events,
    )