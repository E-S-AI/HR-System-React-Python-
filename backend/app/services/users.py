import asyncio
import base64
import secrets
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import delete, exists, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import generate_pin, hash_secret
from app.core.text import norm_search, to_ascii_digits
from app.models import Employee, EmployeeChangeLog, Role, User
from app.models.org import OrgUnit, UserScope
from app.schemas.user import (
    BulkSkippedItem,
    BulkUserCreateRequest,
    BulkUserCreateResult,
    StaffCreate,
    UserCreate,
)
from app.services.audit import log_audit
from app.services.scope import descendant_ids, get_scope

PRIVILEGED = {"CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR"}
TWOFA_ROLES = {"CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR", "MANAGER"}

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


def is_admin(user: User) -> bool:
    return user.is_super_admin or "CENTRAL_ADMIN" in {r.code for r in user.roles}


def is_privileged(user: User) -> bool:
    return user.is_super_admin or bool({r.code for r in user.roles} & PRIVILEGED)


def requires_2fa(user: User) -> bool:
    return user.is_super_admin or bool({r.code for r in user.roles} & TWOFA_ROLES)


def _generate_random_password(length: int = 10) -> str:
    """يولّد كلمة مرور عشوائية واضحة وسهلة القراءة (بدون أحرف متشابهة مثل O/0 و l/1)."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
    upper = secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ")
    lower = secrets.choice("abcdefghijkmnpqrstuvwxyz")
    digit = secrets.choice("23456789")
    rest = [secrets.choice(alphabet) for _ in range(max(5, length - 3))]
    chars = [upper, lower, digit, *rest]
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def _is_active_employee(emp: Employee) -> bool:
    if emp.termination_date is not None:
        return False
    norm_st = norm_search(emp.employment_status or "")
    if norm_st and any(kw in norm_st for kw in _INACTIVE_KEYWORDS):
        return False
    return True


async def get_manageable_user(db: AsyncSession, actor: User, user_id: int) -> User:
    target = await db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="الحساب غير موجود")

    target_roles = {r.code for r in target.roles}
    if (target.is_super_admin or target_roles & PRIVILEGED) and not is_admin(actor):
        raise HTTPException(
            status_code=403, detail="لا تملك صلاحية التعديل على حسابات المسؤولين"
        )

    scope = await get_scope(db, actor)
    if scope is not None:
        employee = await db.get(Employee, target.employee_id) if target.employee_id else None
        if employee is None or not scope.allows(
            employee.governorate_code, employee.org_unit_id
        ):
            raise HTTPException(status_code=404, detail="الحساب غير موجود")
    return target


async def create_employee_account(
    db: AsyncSession, actor: User, data: UserCreate
) -> tuple[User, str]:
    employee = await db.get(Employee, data.employee_id)
    scope = await get_scope(db, actor)
    if employee is None or (
        scope is not None
        and not scope.allows(employee.governorate_code, employee.org_unit_id)
    ):
        raise HTTPException(status_code=404, detail="الموظف غير موجود")
    if await db.scalar(select(User.id).where(User.employee_id == employee.id)):
        raise HTTPException(status_code=409, detail="لهذا الموظف حساب مسبقاً")

    role = await db.scalar(select(Role).where(Role.code == "EMPLOYEE"))
    if role is None:
        raise HTTPException(status_code=500, detail="دور الموظف غير موجود، شغّل seed")

    pin = generate_pin()
    user = User(
        phone_number=to_ascii_digits(data.phone_number or employee.phone_number).strip(),
        password_hash=await hash_secret(data.password),
        static_login_pin_hash=await hash_secret(pin),
        pin_generated_at=datetime.now(timezone.utc),
        employee_id=employee.id,
        created_by_user_id=actor.id,
    )
    user.roles.append(role)
    is_assigned_manager = await db.scalar(
        select(OrgUnit.id)
        .where(OrgUnit.manager_employee_id == employee.id, OrgUnit.is_active.is_(True))
        .limit(1)
    )
    if is_assigned_manager is not None:
        mgr_role = await db.scalar(select(Role).where(Role.code == "MANAGER"))
        if mgr_role is not None:
            user.roles.append(mgr_role)
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="رقم الهاتف مستخدم لحساب آخر")
    return user, pin


async def create_staff_account(
    db: AsyncSession, actor: User, data: StaffCreate
) -> tuple[User, str]:
    role = await db.scalar(select(Role).where(Role.code == data.role_code))
    if role is None:
        raise HTTPException(status_code=422, detail="الدور غير موجود، شغّل seed")

    if data.employee_id is not None:
        employee = await db.get(Employee, data.employee_id)
        if employee is None:
            raise HTTPException(status_code=404, detail="الموظف غير موجود")
        if await db.scalar(select(User.id).where(User.employee_id == employee.id)):
            raise HTTPException(status_code=409, detail="لهذا الموظف حساب مسبقاً")

    gov_code = (data.governorate_code or "").strip() or None
    if data.role_code == "DIRECTORATE_HR":
        if data.org_unit_id is None and gov_code is None:
            raise HTTPException(
                status_code=422,
                detail="يجب تحديد المديرية (الوحدة التنظيمية) أو المحافظة لحساب الموارد البشرية الفرعية",
            )
        if data.org_unit_id is not None:
            if await db.get(OrgUnit, data.org_unit_id) is None:
                raise HTTPException(status_code=404, detail="الوحدة التنظيمية غير موجودة")
        if gov_code is not None:
            gov_exists = await db.scalar(
                text(
                    "SELECT 1 FROM governorates_matrix WHERE governorate_code = :code"
                ),
                {"code": gov_code},
            )
            if not gov_exists:
                raise HTTPException(status_code=404, detail="المحافظة غير موجودة")

    pin = generate_pin()  # مؤقت: لأول دخول وتفعيل Google Authenticator فقط
    user = User(
        phone_number=to_ascii_digits(data.phone_number).strip(),
        password_hash=await hash_secret(data.password),
        static_login_pin_hash=await hash_secret(pin),
        pin_generated_at=datetime.now(timezone.utc),
        employee_id=data.employee_id,
        created_by_user_id=actor.id,
    )
    user.roles.append(role)
    db.add(user)
    try:
        await db.flush()
        if data.role_code == "DIRECTORATE_HR":
            db.add(
                UserScope(
                    user_id=user.id,
                    org_unit_id=data.org_unit_id,
                    governorate_code=gov_code,
                    include_sub_units=data.include_sub_units,
                )
            )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="رقم الهاتف مستخدم لحساب آخر")
    return user, pin


async def update_phone(
    db: AsyncSession,
    actor: User,
    user_id: int,
    new_phone: str,
    sync_employee_phone: bool = True,
) -> tuple[User, str | None, str | None]:
    """تغيير رقم هاتف الدخول لحساب موظف أو إداري مع خيار تحديث بطاقة الموظف المرتبطة."""
    target = await get_manageable_user(db, actor, user_id)
    cleaned = to_ascii_digits(new_phone).strip()
    if len(cleaned) < 7 or len(cleaned) > 30:
        raise HTTPException(
            status_code=422, detail="رقم الهاتف غير صالح (يجب أن يكون بين 7 و30 خانة)"
        )
    if cleaned.startswith("del_"):
        raise HTTPException(status_code=422, detail="صيغة رقم الهاتف غير مسموح بها")

    old_phone = target.phone_number
    if cleaned == old_phone:
        emp = await db.get(Employee, target.employee_id) if target.employee_id else None
        return (
            target,
            (emp.full_name_spaced if emp else None),
            (emp.employee_code if emp else None),
        )

    exists_other = await db.scalar(
        select(User.id).where(User.phone_number == cleaned, User.id != target.id)
    )
    if exists_other is not None:
        raise HTTPException(status_code=409, detail="رقم الهاتف الجديد مستخدم لحساب آخر")

    target.phone_number = cleaned
    emp: Employee | None = None
    emp_synced = False

    if target.employee_id is not None:
        emp = await db.get(Employee, target.employee_id)
        if emp is not None and sync_employee_phone and emp.phone_number != cleaned:
            old_emp_phone = emp.phone_number
            emp.phone_number = cleaned
            emp.updated_by_hr_id = actor.id
            db.add(
                EmployeeChangeLog(
                    employee_id=emp.id,
                    changed_by_user_id=actor.id,
                    field_name="phone_number",
                    old_value=old_emp_phone,
                    new_value=cleaned,
                    change_reason="تحديث رقم الهاتف من شاشة إدارة المستخدمين",
                )
            )
            emp_synced = True

    log_audit(
        db,
        user_id=actor.id,
        action_type="USER_PHONE_CHANGE",
        target_table="users",
        target_record_id=target.id,
        old_data={"phone_number": old_phone},
        new_data={"phone_number": cleaned, "employee_synced": emp_synced},
    )

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="رقم الهاتف الجديد مستخدم لحساب آخر")

    await db.refresh(target)
    return (
        target,
        (emp.full_name_spaced if emp else None),
        (emp.employee_code if emp else None),
    )


async def delete_account(
    db: AsyncSession, actor: User, user_id: int
) -> tuple[str, str]:
    """
    حذف حساب مستخدم بأمان:
    - إذا لم يكن للحساب أي سجلات تاريخية مرتبطة بمفاتيح أجنبية -> يُحذف نهائياً من قاعدة البيانات.
    - إذا كان مرتبطاً بسجلات تاريخية (إجازات، تعديلات، تدقيق، استيراد...) -> يُؤرشف ويُعطّل نهائياً
      مع فك ارتباطه بالموظف وتحرير رقم هاتفه حتى يمكن إنشاء حساب جديد للموظف أو إعادة استخدام الرقم.
    """
    if user_id == actor.id:
        raise HTTPException(status_code=400, detail="لا يمكنك حذف حسابك الشخصي")

    target = await get_manageable_user(db, actor, user_id)
    if target.is_super_admin:
        raise HTTPException(status_code=403, detail="لا يمكن حذف حساب المدير الأعلى للنظام")

    old_phone = target.phone_number
    old_emp_id = target.employee_id
    old_roles = [r.code for r in target.roles]

    await db.execute(delete(UserScope).where(UserScope.user_id == target.id))
    target.roles.clear()
    await db.flush()

    if old_emp_id is not None:
        from app.services.manager_routing import reconcile_pending_manager_requests

        target.is_active = False
        await db.flush()
        await reconcile_pending_manager_requests(
            db,
            actor_id=actor.id,
            reason="حذف حساب المدير المباشر",
        )

    hard_deleted = False
    try:
        async with db.begin_nested():
            await db.delete(target)
            await db.flush()
        hard_deleted = True
    except IntegrityError:
        hard_deleted = False

    if hard_deleted:
        log_audit(
            db,
            user_id=actor.id,
            action_type="USER_DELETE",
            target_table="users",
            target_record_id=user_id,
            old_data={
                "phone_number": old_phone,
                "employee_id": old_emp_id,
                "roles": old_roles,
            },
            new_data={"mode": "hard_deleted"},
        )
        await db.commit()
        return "hard_deleted", "تم حذف الحساب نهائياً من قاعدة البيانات."

    archived_phone = f"del_{target.id}_{old_phone}"[:30]
    target.is_active = False
    target.employee_id = None
    target.phone_number = archived_phone
    target.require_google_auth = False
    target.google_auth_secret_encrypted = None
    target.static_login_pin_hash = await hash_secret(generate_pin())
    target.password_hash = await hash_secret(secrets.token_urlsafe(24))
    target.locked_until = None
    target.failed_login_attempts = 0

    log_audit(
        db,
        user_id=actor.id,
        action_type="USER_DELETE",
        target_table="users",
        target_record_id=user_id,
        old_data={
            "phone_number": old_phone,
            "employee_id": old_emp_id,
            "roles": old_roles,
        },
        new_data={
            "mode": "archived_unlinked",
            "archived_phone": archived_phone,
        },
    )
    await db.commit()
    return (
        "archived_unlinked",
        "تم حذف الحساب منطقياً (فك ارتباطه بالموظف وتحرير رقم الهاتف) حفاظاً على سلامة سجل التدقيق والعمليات السابقة.",
    )


def _build_bulk_credentials_xlsx(
    created_rows: list[dict], skipped_rows: list[BulkSkippedItem]
) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    from app.services.excel_utils import put_cell, workbook_bytes

    wb = Workbook()
    header_fill = PatternFill(start_color="0B2E25", end_color="0B2E25", fill_type="solid")
    header_font = Font(bold=True, color="CEB682")

    def style_sheet(ws, widths: list[int]) -> None:
        ws.sheet_view.rightToLeft = True
        ws.freeze_panes = "A2"
        if ws.max_row >= 1 and ws.max_column >= 1:
            ws.auto_filter.ref = f"A1:{get_column_letter(ws.max_column)}{ws.max_row}"
        for idx, w in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(idx)].width = w
            c = ws.cell(row=1, column=idx)
            c.fill = header_fill
            c.font = header_font
            c.alignment = Alignment(horizontal="center", vertical="center")

    ws_ok = wb.active
    ws_ok.title = "الحسابات المنشأة"
    headers = [
        "رقم الموظف",
        "الكود الوظيفي",
        "اسم الموظف",
        "المحافظة",
        "الوحدة التنظيمية",
        "رقم الهاتف (اسم الدخول)",
        "كلمة المرور",
        "الرمز السري (PIN)",
        "نوع الحساب / الدور",
        "بوابة الدخول",
    ]
    for col, h in enumerate(headers, start=1):
        put_cell(ws_ok, 1, col, h)

    for r_idx, item in enumerate(created_rows, start=2):
        is_mgr = "MANAGER" in item["roles"]
        vals = [
            item["employee_id"],
            item["employee_code"] or "",
            item["full_name"],
            item["governorate_code"] or "",
            item["org_unit_name"] or "",
            item["phone_number"],
            item["password"],
            item["static_pin"],
            "مدير وحدة + موظف (يتطلب 2FA)" if is_mgr else "موظف",
            "/admin/login (تفعيل Google Authenticator بالـ PIN لأول مرة)"
            if is_mgr
            else "/login (بوابة الموظفين)",
        ]
        for c_idx, v in enumerate(vals, start=1):
            put_cell(ws_ok, r_idx, c_idx, v)

    style_sheet(ws_ok, [12, 18, 28, 12, 30, 18, 18, 16, 26, 42])

    if skipped_rows:
        ws_skip = wb.create_sheet("الموظفون المتخطون")
        skip_headers = ["رقم الموظف", "الكود الوظيفي", "اسم الموظف", "رقم الهاتف", "سبب التخطي"]
        for col, h in enumerate(skip_headers, start=1):
            put_cell(ws_skip, 1, col, h)
        for r_idx, sk in enumerate(skipped_rows, start=2):
            for c_idx, v in enumerate(
                [
                    sk.employee_id,
                    sk.employee_code or "",
                    sk.full_name,
                    sk.phone_number or "",
                    sk.reason,
                ],
                start=1,
            ):
                put_cell(ws_skip, r_idx, c_idx, v)
        style_sheet(ws_skip, [12, 18, 28, 18, 40])

    return workbook_bytes(wb)


async def bulk_create_employee_accounts(
    db: AsyncSession, actor: User, data: BulkUserCreateRequest
) -> BulkUserCreateResult:
    """
    إنشاء حسابات دفعة واحدة لجميع الموظفين النشطين الذين ليس لديهم حساب بعد (ضمن نطاق الصلاحية والفلاتر).
    يدعم وضع المعاينة (dry_run=True) ويعيد ملف Excel (base64) ببيانات الدخول التي تظهر مرة واحدة فقط.
    """
    emp_role = await db.scalar(select(Role).where(Role.code == "EMPLOYEE"))
    if emp_role is None:
        raise HTTPException(status_code=500, detail="دور الموظف غير موجود، شغّل seed")
    mgr_role = await db.scalar(select(Role).where(Role.code == "MANAGER"))

    scope = await get_scope(db, actor)

    stmt = (
        select(Employee)
        .where(
            Employee.termination_date.is_(None),
            ~exists().where(User.employee_id == Employee.id),
        )
        .order_by(Employee.id)
    )
    if scope is not None:
        stmt = stmt.where(scope.employee_filter())
    if data.governorate_code:
        stmt = stmt.where(Employee.governorate_code == data.governorate_code)
    if data.org_unit_id is not None:
        if data.include_sub_units:
            unit_ids = await descendant_ids(db, {data.org_unit_id})
            stmt = stmt.where(Employee.org_unit_id.in_(list(unit_ids)))
        else:
            stmt = stmt.where(Employee.org_unit_id == data.org_unit_id)

    candidates = list((await db.scalars(stmt)).all())

    existing_phones = set((await db.scalars(select(User.phone_number))).all())
    all_units = (await db.scalars(select(OrgUnit))).all()
    unit_names = {u.id: u.name_ar for u in all_units}
    manager_emp_ids = {
        u.manager_employee_id
        for u in all_units
        if u.is_active and u.manager_employee_id is not None
    }

    seen_batch_phones: set[str] = set()
    eligible: list[tuple[Employee, str]] = []
    skipped: list[BulkSkippedItem] = []

    for emp in candidates:
        if not _is_active_employee(emp):
            skipped.append(
                BulkSkippedItem(
                    employee_id=emp.id,
                    employee_code=emp.employee_code,
                    full_name=emp.full_name_spaced,
                    phone_number=emp.phone_number,
                    reason=f"حالة وظيفية غير نشطة ({emp.employment_status or 'منتهي'})",
                )
            )
            continue

        phone_clean = to_ascii_digits(emp.phone_number or "").strip()
        if len(phone_clean) < 7 or len(phone_clean) > 30:
            skipped.append(
                BulkSkippedItem(
                    employee_id=emp.id,
                    employee_code=emp.employee_code,
                    full_name=emp.full_name_spaced,
                    phone_number=emp.phone_number,
                    reason="رقم الهاتف مفقود أو غير صالح",
                )
            )
            continue

        if phone_clean in existing_phones:
            skipped.append(
                BulkSkippedItem(
                    employee_id=emp.id,
                    employee_code=emp.employee_code,
                    full_name=emp.full_name_spaced,
                    phone_number=phone_clean,
                    reason="رقم الهاتف مستخدم مسبقاً لحساب آخر",
                )
            )
            continue

        if phone_clean in seen_batch_phones:
            skipped.append(
                BulkSkippedItem(
                    employee_id=emp.id,
                    employee_code=emp.employee_code,
                    full_name=emp.full_name_spaced,
                    phone_number=phone_clean,
                    reason="رقم الهاتف مكرر مع موظف آخر في نفس الدفعة",
                )
            )
            continue

        if len(eligible) >= data.limit:
            skipped.append(
                BulkSkippedItem(
                    employee_id=emp.id,
                    employee_code=emp.employee_code,
                    full_name=emp.full_name_spaced,
                    phone_number=phone_clean,
                    reason=f"تجاوز حد الدفعة الواحدة ({data.limit}) — أعد التشغيل للدفعة التالية",
                )
            )
            continue

        seen_batch_phones.add(phone_clean)
        eligible.append((emp, phone_clean))

    if data.dry_run or not eligible:
        return BulkUserCreateResult(
            dry_run=data.dry_run,
            eligible_count=len(eligible),
            created_count=0,
            skipped_count=len(skipped),
            skipped=skipped[:200],
            excel_base64=None,
            filename=None,
        )

    shared_pw_hash = (
        await hash_secret(data.shared_password)
        if data.password_mode == "shared" and data.shared_password
        else None
    )

    async def _prep(emp: Employee, phone_clean: str) -> dict:
        plain_pw = (
            data.shared_password
            if data.password_mode == "shared" and data.shared_password
            else _generate_random_password(10)
        )
        plain_pin = generate_pin()
        if shared_pw_hash is not None:
            pw_hash = shared_pw_hash
            pin_hash = await hash_secret(plain_pin)
        else:
            pw_hash, pin_hash = await asyncio.gather(
                hash_secret(plain_pw), hash_secret(plain_pin)
            )
        return {
            "emp": emp,
            "phone": phone_clean,
            "plain_pw": plain_pw,
            "plain_pin": plain_pin,
            "pw_hash": pw_hash,
            "pin_hash": pin_hash,
        }

    prepared = await asyncio.gather(*(_prep(e, p) for e, p in eligible))

    now = datetime.now(timezone.utc)
    created_rows: list[dict] = []

    for item in prepared:
        emp: Employee = item["emp"]
        user = User(
            phone_number=item["phone"],
            password_hash=item["pw_hash"],
            static_login_pin_hash=item["pin_hash"],
            pin_generated_at=now,
            employee_id=emp.id,
            created_by_user_id=actor.id,
        )
        roles_assigned = ["EMPLOYEE"]
        user.roles.append(emp_role)
        if emp.id in manager_emp_ids and mgr_role is not None:
            user.roles.append(mgr_role)
            roles_assigned.append("MANAGER")
        db.add(user)
        created_rows.append(
            {
                "employee_id": emp.id,
                "employee_code": emp.employee_code,
                "full_name": emp.full_name_spaced,
                "governorate_code": emp.governorate_code,
                "org_unit_name": unit_names.get(emp.org_unit_id) if emp.org_unit_id else None,
                "phone_number": item["phone"],
                "password": item["plain_pw"],
                "static_pin": item["plain_pin"],
                "roles": roles_assigned,
            }
        )

    log_audit(
        db,
        user_id=actor.id,
        action_type="USER_BULK_CREATE",
        target_table="users",
        new_data={
            "created_count": len(created_rows),
            "skipped_count": len(skipped),
            "password_mode": data.password_mode,
            "governorate_code": data.governorate_code,
            "org_unit_id": data.org_unit_id,
        },
    )

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail="حدث تعارض متزامن في أرقام الهواتف أو الحسابات أثناء الإنشاء، أعد المحاولة",
        )

    xlsx_bytes = _build_bulk_credentials_xlsx(created_rows, skipped)
    stamp = now.strftime("%Y%m%d_%H%M")
    return BulkUserCreateResult(
        dry_run=False,
        eligible_count=len(eligible),
        created_count=len(created_rows),
        skipped_count=len(skipped),
        skipped=skipped[:200],
        excel_base64=base64.b64encode(xlsx_bytes).decode("ascii"),
        filename=f"bulk_accounts_{stamp}.xlsx",
    )


async def reset_password(
    db: AsyncSession, actor: User, user_id: int, new_password: str
) -> None:
    target = await get_manageable_user(db, actor, user_id)
    target.password_hash = await hash_secret(new_password)
    target.password_reset_by_user_id = actor.id
    target.password_reset_at = datetime.now(timezone.utc)
    target.failed_login_attempts = 0
    target.locked_until = None
    await db.commit()


async def reset_pin(db: AsyncSession, actor: User, user_id: int) -> str:
    target = await get_manageable_user(db, actor, user_id)
    if target.require_google_auth:
        raise HTTPException(
            status_code=400,
            detail="هذا الحساب يدخل بـ Google Authenticator ولا رمز ثابت له",
        )
    pin = generate_pin()
    target.static_login_pin_hash = await hash_secret(pin)
    target.pin_generated_at = datetime.now(timezone.utc)
    target.pin_reset_by_user_id = actor.id
    target.failed_login_attempts = 0
    target.locked_until = None
    await db.commit()
    return pin


async def reset_2fa(db: AsyncSession, actor: User, user_id: int) -> str:
    target = await db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="الحساب غير موجود")
    if target.id == actor.id:
        raise HTTPException(
            status_code=400, detail="لا يمكنك إعادة تعيين مصادقتك بنفسك"
        )
    if not target.require_google_auth:
        raise HTTPException(
            status_code=400, detail="المصادقة الثنائية غير مفعلة لهذا الحساب"
        )
    pin = generate_pin()
    target.require_google_auth = False
    target.google_auth_secret_encrypted = None
    target.static_login_pin_hash = await hash_secret(pin)
    target.pin_generated_at = datetime.now(timezone.utc)
    target.pin_reset_by_user_id = actor.id
    target.failed_login_attempts = 0
    target.locked_until = None
    await db.commit()
    return pin


async def unlock(db: AsyncSession, actor: User, user_id: int) -> None:
    target = await get_manageable_user(db, actor, user_id)
    target.failed_login_attempts = 0
    target.locked_until = None
    await db.commit()


async def set_active(
    db: AsyncSession, actor: User, user_id: int, active: bool
) -> User:
    if user_id == actor.id:
        raise HTTPException(status_code=400, detail="لا يمكنك تعطيل حسابك بنفسك")
    target = await get_manageable_user(db, actor, user_id)
    target.is_active = active
    await db.flush()
    if not active and target.employee_id is not None:
        from app.services.manager_routing import reconcile_pending_manager_requests

        await reconcile_pending_manager_requests(
            db,
            actor_id=actor.id,
            reason="تعطيل حساب المدير المباشر",
        )
    await db.commit()
    return target
