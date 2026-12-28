from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Employee, Governorate, OrgUnit, User, UserScope
from app.schemas.org import OrgUnitCreate, OrgUnitUpdate, ScopeCreate

MAX_LEVEL = 5


async def _check_governorate(db: AsyncSession, code: str | None) -> None:
    if code and not await db.scalar(
        select(Governorate.id).where(Governorate.governorate_code == code)
    ):
        raise HTTPException(status_code=422, detail="رمز المحافظة غير موجود")


async def create_org_unit(db: AsyncSession, data: OrgUnitCreate) -> OrgUnit:
    level = 1
    governorate = data.governorate_code
    if data.parent_id is not None:
        parent = await db.get(OrgUnit, data.parent_id)
        if parent is None:
            raise HTTPException(status_code=422, detail="الوحدة الأب غير موجودة")
        level = parent.level_number + 1
        if level > MAX_LEVEL:
            raise HTTPException(
                status_code=422, detail="الحد الأقصى للمستويات التنظيمية 5"
            )
        governorate = governorate or parent.governorate_code
    await _check_governorate(db, governorate)

    unit = OrgUnit(
        code=data.code.strip(),
        name_ar=data.name_ar.strip(),
        level_number=level,
        governorate_code=governorate,
        parent_id=data.parent_id,
    )
    db.add(unit)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="كود الوحدة مستخدم مسبقاً")
    await db.refresh(unit)
    return unit


async def update_org_unit(
    db: AsyncSession, unit_id: int, data: OrgUnitUpdate
) -> OrgUnit:
    unit = await db.get(OrgUnit, unit_id)
    if unit is None:
        raise HTTPException(status_code=404, detail="الوحدة غير موجودة")
    fields = set(data.model_fields_set)

    parent_changed = "parent_id" in fields
    new_parent_id = data.parent_id if parent_changed else unit.parent_id
    new_gov = (
        data.governorate_code if "governorate_code" in fields else unit.governorate_code
    )

    if parent_changed:
        if new_parent_id is not None:
            if new_parent_id == unit_id:
                raise HTTPException(status_code=422, detail="لا يمكن أن تكون الوحدة أباً لنفسها")
            parent = await db.get(OrgUnit, new_parent_id)
            if parent is None:
                raise HTTPException(status_code=422, detail="الوحدة الأب غير موجودة")
            if await _is_descendant(db, new_parent_id, unit_id):
                raise HTTPException(
                    status_code=422, detail="لا يمكن نقل الوحدة تحت إحدى وحداتها الفرعية"
                )
        await _check_governorate(db, new_gov)
        await _relevel_subtree(db, unit, new_parent_id, new_gov)

    if "code" in fields and data.code is not None:
        unit.code = data.code.strip()
    if "name_ar" in fields and data.name_ar is not None:
        unit.name_ar = data.name_ar.strip()
    if "is_active" in fields and data.is_active is not None:
        unit.is_active = data.is_active
    unit.governorate_code = new_gov
    if parent_changed or ("is_active" in fields and data.is_active is not None):
        from app.services.manager_routing import (
            reconcile_pending_manager_requests,
            sync_manager_role,
        )

        await db.flush()
        if unit.manager_employee_id is not None and not unit.is_active:
            await sync_manager_role(db, unit.manager_employee_id, None)
        await reconcile_pending_manager_requests(
            db, reason="تعديل تسلسل أو حالة الوحدة التنظيمية"
        )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="كود الوحدة مستخدم مسبقاً")
    await db.refresh(unit)
    return unit


async def _is_descendant(db: AsyncSession, candidate_id: int, ancestor_id: int) -> bool:
    """هل candidate تحت ancestor في الشجرة؟ (يمنع الدوران)."""
    current = candidate_id
    seen: set[int] = set()
    while current is not None and current not in seen:
        if current == ancestor_id:
            return True
        seen.add(current)
        current = await db.scalar(
            select(OrgUnit.parent_id).where(OrgUnit.id == current)
        )
    return False


async def _relevel_subtree(
    db: AsyncSession, unit: OrgUnit, new_parent_id: int | None, gov: str | None
) -> None:
    """يضبط parent_id/level ويراجع المستويات التابعة بشرط ألا تتجاوز 5."""
    level = 1
    if new_parent_id is not None:
        parent = await db.get(OrgUnit, new_parent_id)
        level = parent.level_number + 1
    unit.parent_id = new_parent_id
    unit.governorate_code = gov
    unit.level_number = level
    await db.flush()

    # تحديث مستويات الأحفاد
    queue = [(unit.id, level)]
    while queue:
        parent_id, parent_level = queue.pop()
        children = (
            await db.scalars(select(OrgUnit).where(OrgUnit.parent_id == parent_id))
        ).all()
        for child in children:
            child.level_number = parent_level + 1
            if child.level_number > MAX_LEVEL:
                raise HTTPException(
                    status_code=422,
                    detail="الحد الأقصى للمستويات التنظيمية 5 (النقل يتجاوز العمق المسموح)",
                )
            queue.append((child.id, child.level_number))
    await db.flush()


async def delete_org_unit(db: AsyncSession, unit_id: int) -> None:
    unit = await db.get(OrgUnit, unit_id)
    if unit is None:
        raise HTTPException(status_code=404, detail="الوحدة غير موجودة")
    has_child = await db.scalar(
        select(OrgUnit.id).where(OrgUnit.parent_id == unit_id).limit(1)
    )
    if has_child:
        raise HTTPException(
            status_code=409, detail="لا يمكن حذف وحدة تحتوي على وحدات فرعية"
        )
    has_emp = await db.scalar(
        select(Employee.id).where(Employee.org_unit_id == unit_id).limit(1)
    )
    if has_emp:
        raise HTTPException(
            status_code=409, detail="لا يمكن حذف وحدة مرتبط بها موظفون"
        )
    await db.delete(unit)
    await db.commit()

async def assign_org_unit_manager(
    db: AsyncSession,
    actor: User,
    unit_id: int,
    manager_employee_id: int | None,
) -> dict:
    from app.services.audit import log_audit
    from app.services.manager_routing import (
        reconcile_pending_manager_requests,
        sync_manager_role,
    )

    unit = await db.scalar(
        select(OrgUnit).where(OrgUnit.id == unit_id).with_for_update()
    )
    if unit is None:
        raise HTTPException(status_code=404, detail="الوحدة التنظيمية غير موجودة")

    new_mgr_emp: Employee | None = None
    if manager_employee_id is not None:
        new_mgr_emp = await db.get(Employee, manager_employee_id)
        if new_mgr_emp is None:
            raise HTTPException(status_code=404, detail="الموظف المختار غير موجود")
        if new_mgr_emp.termination_date is not None:
            raise HTTPException(
                status_code=422,
                detail="لا يمكن تعيين موظف منتهية خدمته كمدير وحدة",
            )

    old_mgr_id = unit.manager_employee_id
    unit.manager_employee_id = manager_employee_id
    await db.flush()

    old_info: dict = {}
    if old_mgr_id is not None and old_mgr_id != manager_employee_id:
        old_info = await sync_manager_role(db, old_mgr_id, actor.id)

    new_info: dict = {}
    if manager_employee_id is not None:
        new_info = await sync_manager_role(db, manager_employee_id, actor.id)

    escalated = await reconcile_pending_manager_requests(
        db,
        actor_id=actor.id,
        reason=f"تحديث مدير الوحدة ({unit.name_ar})",
    )

    log_audit(
        db,
        user_id=actor.id,
        action_type="ORG_MANAGER_ASSIGN",
        target_table="org_units",
        target_record_id=unit.id,
        org_unit_id=unit.id,
        old_data={"manager_employee_id": old_mgr_id},
        new_data={
            "manager_employee_id": manager_employee_id,
            "escalated_requests": escalated,
        },
    )
    await db.commit()
    await db.refresh(unit)

    return {
        "unit": unit,
        "manager_employee_name": new_mgr_emp.full_name_spaced if new_mgr_emp else None,
        "escalated_requests": escalated,
        "warning": new_info.get("warning"),
        "needs_2fa_enrollment": bool(new_info.get("needs_2fa_enrollment")),
        "reverted_to_employee_pin": old_info.get("reverted_to_employee_pin"),
        "reverted_user_phone": old_info.get("reverted_user_phone"),
    }


async def list_scopes(db: AsyncSession, user_id: int) -> list[UserScope]:
    rows = await db.scalars(
        select(UserScope).where(UserScope.user_id == user_id).order_by(UserScope.id)
    )
    return list(rows.all())


async def add_scope(db: AsyncSession, user_id: int, data: ScopeCreate) -> UserScope:
    if await db.get(User, user_id) is None:
        raise HTTPException(status_code=404, detail="الحساب غير موجود")
    if data.org_unit_id is not None and await db.get(OrgUnit, data.org_unit_id) is None:
        raise HTTPException(status_code=422, detail="الوحدة التنظيمية غير موجودة")
    await _check_governorate(db, data.governorate_code)

    duplicate = await db.scalar(
        select(UserScope.id).where(
            UserScope.user_id == user_id,
            UserScope.org_unit_id == data.org_unit_id,
            UserScope.governorate_code == data.governorate_code,
        )
    )
    if duplicate:
        raise HTTPException(status_code=409, detail="هذا النطاق مضاف مسبقاً")

    scope = UserScope(
        user_id=user_id,
        org_unit_id=data.org_unit_id,
        governorate_code=data.governorate_code,
        include_sub_units=data.include_sub_units,
    )
    db.add(scope)
    await db.commit()
    await db.refresh(scope)
    return scope


async def delete_scope(db: AsyncSession, user_id: int, scope_id: int) -> None:
    scope = await db.scalar(
        select(UserScope).where(UserScope.id == scope_id, UserScope.user_id == user_id)
    )
    if scope is None:
        raise HTTPException(status_code=404, detail="النطاق غير موجود")
    await db.delete(scope)
    await db.commit()

# ------------------------------------------------------------------ قالب واستيراد Excel
ORG_TEMPLATE_HEADERS = [
    "رمز الوحدة", "اسم الوحدة بالعربية", "رمز الوحدة الأم", "رمز المحافظة", "فعّال",
]


def build_org_template() -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font

    from app.services.excel_utils import put_cell, workbook_bytes

    wb = Workbook()
    ws = wb.active
    ws.title = "الوحدات التنظيمية"
    ws.sheet_view.rightToLeft = True
    for col, header in enumerate(ORG_TEMPLATE_HEADERS, start=1):
        put_cell(ws, 1, col, header).font = Font(bold=True)
    notes = wb.create_sheet("تعليمات")
    notes.sheet_view.rightToLeft = True
    for i, line in enumerate(
        [
            "تعليمات استيراد الوحدات التنظيمية",
            "1) رمز الوحدة فريد ويُستخدم للاستضافة والتحديث (upsert) عند إعادة الاستيراد.",
            "2) رمز الوحدة الأم فارغ للمستوى الأول، ويشير لرمز وحدة موجودة للمستويات التالية.",
            "3) المستويات تُحدد تلقائياً من التسلسل الهرمي (حد أقصى 5 مستويات).",
            "4) رمز المحافظة اختياري، ويُورَّث من الوحدة الأم إن تُرك فارغاً.",
            "5) عمود فعّال: اكتب نعم/لا أو 1/0 (الافتراضي نعم).",
            "6) تُعالَج الصفوف بترتيب الأب قبل الابن، لذا يمكن إدراج وحدات جديدة وأبنائها في نفس الملف.",
        ],
        start=1,
    ):
        notes.cell(row=i, column=1, value=line)
    return workbook_bytes(wb)


def _parse_active(v) -> bool:
    if v is None:
        return True
    s = str(v).strip().lower()
    return s not in ("لا", "0", "false", "غير فعّال", "غير فعال", "")


async def import_org_units(db: AsyncSession, file_path) -> dict:
    from app.services.excel_utils import read_sheet, to_ascii_digits, to_text

    try:
        headers, rows = read_sheet(file_path, None, 1, max_rows=5000)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    from app.services.excel_utils import norm_text

    norm_headers = [norm_text(h) if h else "" for h in headers]
    want = [norm_text(h) for h in ORG_TEMPLATE_HEADERS]
    missing = [ORG_TEMPLATE_HEADERS[i] for i, w in enumerate(want) if w not in norm_headers]
    # اسم الوحدة ورمزها إلزاميان فقط
    required_missing = [h for h in ("رمز الوحدة", "اسم الوحدة بالعربية") if norm_text(h) not in norm_headers]
    if required_missing:
        raise HTTPException(
            status_code=422,
            detail="أعمدة مطلوبة غير موجودة: " + ", ".join(required_missing),
        )
    idx = {w: norm_headers.index(w) for w in want if w in norm_headers}

    def cell(row, key):
        i = idx.get(norm_text(key))
        return row[i] if i is not None and i < len(row) else None

    # جمع الصفوف
    parsed: list[dict] = []
    errors: list[dict] = []
    for row_num, raw in rows:
        code = to_text(cell(raw, "رمز الوحدة"))
        name = to_text(cell(raw, "اسم الوحدة بالعربية"))
        if not code or not name:
            errors.append({"row": row_num, "error": "رمز الوحدة والاسم إلزاميان"})
            continue
        code = to_ascii_digits(code).strip()
        parent_code = to_text(cell(raw, "رمز الوحدة الأم"))
        parent_code = to_ascii_digits(parent_code).strip() if parent_code else None
        gov = to_text(cell(raw, "رمز المحافظة"))
        parsed.append(
            {
                "row": row_num,
                "code": code,
                "name_ar": name.strip(),
                "parent_code": parent_code,
                "governorate_code": gov.strip() if gov else None,
                "is_active": _parse_active(cell(raw, "فعّال")),
            }
        )

    existing = {u.code: u for u in (await db.scalars(select(OrgUnit))).all()}

    # ترتيب الأب قبل الابن (حل الحلقات عبر موجات)
    pending = list(parsed)
    resolved_codes: set[str] = set(existing.keys())
    ordered: list[dict] = []
    progress = True
    while pending and progress:
        progress = False
        remaining = []
        for item in pending:
            pc = item["parent_code"]
            if pc is None or pc in resolved_codes:
                ordered.append(item)
                resolved_codes.add(item["code"])
                progress = True
            else:
                remaining.append(item)
        pending = remaining
    for item in pending:  # بقيت والدتها غير قابلة للحل
        errors.append(
            {
                "row": item["row"],
                "error": f"الوحدة الأم '{item['parent_code']}' غير موجودة أو دائرية",
            }
        )

    code_to_unit = dict(existing)
    created = 0
    updated = 0
    for item in ordered:
        parent = code_to_unit.get(item["parent_code"]) if item["parent_code"] else None
        if item["parent_code"] and parent is None:
            errors.append(
                {"row": item["row"], "error": f"الوحدة الأم '{item['parent_code']}' غير موجودة"}
            )
            continue
        level = (parent.level_number + 1) if parent else 1
        if level > MAX_LEVEL:
            errors.append({"row": item["row"], "error": "تجاوز الحد الأقصى للمستويات (5)"})
            continue
        gov = item["governorate_code"] or (parent.governorate_code if parent else None)
        try:
            await _check_governorate(db, gov)
        except HTTPException as exc:
            errors.append({"row": item["row"], "error": exc.detail})
            continue

        unit = code_to_unit.get(item["code"])
        if unit is None:
            unit = OrgUnit(
                code=item["code"],
                name_ar=item["name_ar"],
                level_number=level,
                governorate_code=gov,
                parent_id=parent.id if parent else None,
                is_active=item["is_active"],
            )
            db.add(unit)
            await db.flush()
            code_to_unit[item["code"]] = unit
            created += 1
        else:
            unit.name_ar = item["name_ar"]
            unit.level_number = level
            unit.governorate_code = gov
            unit.parent_id = parent.id if parent else None
            unit.is_active = item["is_active"]
            updated += 1

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="تعذّر حفظ الوحدات، تحقق من تكرار الأكواد")
    return {"created": created, "updated": updated, "errors": errors}
