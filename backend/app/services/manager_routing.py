from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import generate_pin, hash_secret
from app.models import Employee, LeaveApprovalLog, LeaveRequest, OrgUnit, Role, User
from app.services.audit import log_audit

PRIVILEGED_ROLES = {"CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR"}


async def _load_routing_maps(
    db: AsyncSession,
) -> tuple[dict[int, OrgUnit], dict[int, tuple[Employee, User]]]:
    """يحمل شجرة الوحدات والمدراء النشطين (موظف غير منتهية خدمته + حساب فعّال) بدفعتين فقط."""
    units = (await db.scalars(select(OrgUnit))).all()
    unit_map = {u.id: u for u in units}
    mgr_emp_ids = {
        u.manager_employee_id for u in units if u.manager_employee_id is not None
    }
    active_managers: dict[int, tuple[Employee, User]] = {}
    if mgr_emp_ids:
        rows = (
            await db.execute(
                select(Employee, User)
                .join(User, User.employee_id == Employee.id)
                .where(
                    Employee.id.in_(list(mgr_emp_ids)),
                    Employee.termination_date.is_(None),
                    User.is_active.is_(True),
                )
            )
        ).all()
        for emp, usr in rows:
            active_managers[emp.id] = (emp, usr)
    return unit_map, active_managers


def _directorate_root_id(
    unit_id: int | None, unit_map: dict[int, OrgUnit]
) -> int | None:
    """يرجع معرّف وحدة المستوى 2 (المديرية/الفرع) التي تتبع لها الوحدة لاكتشاف النقل بين المركزية والفرعية."""
    cur = unit_id
    seen: set[int] = set()
    l2_id: int | None = None
    while cur is not None and cur not in seen and len(seen) < 12:
        seen.add(cur)
        u = unit_map.get(cur)
        if u is None:
            break
        if u.level_number == 2:
            l2_id = u.id
        cur = u.parent_id
    return l2_id


def resolve_manager_from_maps(
    employee_id: int,
    org_unit_id: int | None,
    unit_map: dict[int, OrgUnit],
    active_managers: dict[int, tuple[Employee, User]],
) -> tuple[Employee | None, User | None, OrgUnit | None]:
    """
    يصعد في شجرة الهيكل التنظيمي من وحدة الموظف الحالية حتى الجذر ليجد أقرب مدير مباشر نشط:
    - يتخطى الموظف نفسه (منع الموافقة الذاتية وتصعيد طلب المدير لمدير المستوى الأعلى تلقائياً).
    - يتخطى أي وحدة غير نشطة أو مدير حسابه موقوف/غير موجود/منتهية خدمته.
    - يرجع (None, None, None) إن لم يوجد أي مدير نشط حتى قمة الشجرة.
    """
    cur_id = org_unit_id
    seen: set[int] = set()
    while cur_id is not None and cur_id not in seen and len(seen) < 12:
        seen.add(cur_id)
        unit = unit_map.get(cur_id)
        if unit is None:
            break
        mgr_emp_id = unit.manager_employee_id
        if (
            unit.is_active
            and mgr_emp_id is not None
            and mgr_emp_id != employee_id
            and mgr_emp_id in active_managers
        ):
            mgr_emp, mgr_user = active_managers[mgr_emp_id]
            return mgr_emp, mgr_user, unit
        cur_id = unit.parent_id
    return None, None, None


async def resolve_approving_manager(
    db: AsyncSession, employee: Employee
) -> tuple[Employee | None, User | None, OrgUnit | None]:
    unit_map, active_managers = await _load_routing_maps(db)
    return resolve_manager_from_maps(
        employee.id, employee.org_unit_id, unit_map, active_managers
    )


async def is_current_manager_for_request(
    db: AsyncSession, manager_user: User, req: LeaveRequest
) -> bool:
    if manager_user.employee_id is None or req.employee_id == manager_user.employee_id:
        return False
    emp = await db.get(Employee, req.employee_id)
    if emp is None:
        return False
    _, mgr_user, _ = await resolve_approving_manager(db, emp)
    return mgr_user is not None and mgr_user.id == manager_user.id


async def pending_request_ids_for_manager(
    db: AsyncSession, manager_user: User
) -> list[int]:
    """يرجع معرّفات طلبات PENDING_MANAGER_APPROVAL التي يكون هذا المدير هو المسؤول المباشر عنها الآن."""
    if manager_user.employee_id is None:
        return []
    unit_map, active_managers = await _load_routing_maps(db)
    managed_roots = {
        uid
        for uid, u in unit_map.items()
        if u.is_active and u.manager_employee_id == manager_user.employee_id
    }
    if not managed_roots:
        return []

    children_of: dict[int | None, list[int]] = {}
    for uid, u in unit_map.items():
        children_of.setdefault(u.parent_id, []).append(uid)

    candidate_units: set[int] = set()
    stack = list(managed_roots)
    while stack:
        cur = stack.pop()
        if cur in candidate_units:
            continue
        candidate_units.add(cur)
        stack.extend(children_of.get(cur, []))

    rows = (
        await db.execute(
            select(LeaveRequest.id, LeaveRequest.employee_id, Employee.org_unit_id)
            .join(Employee, Employee.id == LeaveRequest.employee_id)
            .where(
                LeaveRequest.status == "PENDING_MANAGER_APPROVAL",
                LeaveRequest.employee_id != manager_user.employee_id,
                Employee.org_unit_id.in_(list(candidate_units)),
            )
        )
    ).all()

    matched: list[int] = []
    for req_id, emp_id, emp_unit_id in rows:
        _, resolved_user, _ = resolve_manager_from_maps(
            emp_id, emp_unit_id, unit_map, active_managers
        )
        if resolved_user is not None and resolved_user.id == manager_user.id:
            matched.append(req_id)
    return matched


async def sync_manager_role(
    db: AsyncSession, employee_id: int, actor_id: int | None
) -> dict:
    """
    يزامن دور MANAGER لحساب الموظف حسب عدد الوحدات النشطة التي يديرها فعلياً:
    - إذا أصبح يدير وحدة أو أكثر -> يضيف دور MANAGER (ويصبح OTP 2FA إلزامياً فوراً).
    - إذا لم يعد يدير أي وحدة -> يسحب دور MANAGER.
      * حماية حرجة: إذا لم يعد لديه أي دور إداري وكان 2FA مفعلاً (وبالتالي بلا PIN)،
        يعيد الحساب تلقائياً لوضع الموظف العادي ويولّد PIN جديداً فوراً لمنع قفل الحساب!
    """
    info: dict = {
        "warning": None,
        "reverted_to_employee_pin": None,
        "reverted_user_phone": None,
        "needs_2fa_enrollment": False,
    }
    managed_count = (
        await db.scalar(
            select(func.count())
            .select_from(OrgUnit)
            .where(
                OrgUnit.manager_employee_id == employee_id,
                OrgUnit.is_active.is_(True),
            )
        )
        or 0
    )

    user = await db.scalar(
        select(User).where(User.employee_id == employee_id).with_for_update()
    )

    if managed_count > 0:
        if user is None:
            info["warning"] = (
                "تم تعيين الموظف كمدير للوحدة، لكن ليس لديه حساب بوابة بعد — "
                "أنشئ حساباً له ليتمكن من الدخول عبر Google Authenticator (OTP 2FA)"
            )
            return info
        if not user.is_active:
            info["warning"] = (
                "تم تعيين الموظف كمدير للوحدة، لكن حسابه موقوف حالياً؛ "
                "ستُصعّد طلبات موظفيه للمدير الأعلى أو HR حتى تفعيل الحساب"
            )
        role_codes = {r.code for r in user.roles}
        if "MANAGER" not in role_codes:
            mgr_role = await db.scalar(select(Role).where(Role.code == "MANAGER"))
            if mgr_role is not None:
                user.roles.append(mgr_role)
        info["needs_2fa_enrollment"] = not user.require_google_auth
        return info

    # لم يعد يدير أي وحدة
    if user is None:
        return info

    mgr_role = next((r for r in user.roles if r.code == "MANAGER"), None)
    if mgr_role is not None:
        user.roles.remove(mgr_role)

    remaining_codes = {r.code for r in user.roles}
    still_needs_2fa = user.is_super_admin or bool(remaining_codes & PRIVILEGED_ROLES)

    if not still_needs_2fa and (
        user.require_google_auth or user.static_login_pin_hash is None
    ):
        new_pin = generate_pin()
        user.require_google_auth = False
        user.google_auth_secret_encrypted = None
        user.static_login_pin_hash = await hash_secret(new_pin)
        user.pin_generated_at = datetime.now(timezone.utc)
        user.pin_reset_by_user_id = actor_id
        info["reverted_to_employee_pin"] = new_pin
        info["reverted_user_phone"] = user.phone_number

    return info


async def reconcile_pending_manager_requests(
    db: AsyncSession,
    *,
    employee_ids: set[int] | None = None,
    actor_id: int | None = None,
    reason: str = "تغيير إداري في الهيكل التنظيمي أو نقل الموظف",
) -> int:
    """
    تراجع الطلبات المعلّقة عند المدير (PENDING_MANAGER_APPROVAL):
    - إن وُجد مدير نشط جديد في مسار الموظف -> يبقى الطلب معلقاً ويظهر تلقائياً عند المدير الجديد.
    - إن لم يعد يوجد أي مدير نشط حتى قمة الشجرة -> يُصعّد تلقائياً إلى PENDING_HR_APPROVAL.
    """
    unit_map, active_managers = await _load_routing_maps(db)
    stmt = (
        select(LeaveRequest, Employee)
        .join(Employee, Employee.id == LeaveRequest.employee_id)
        .where(LeaveRequest.status == "PENDING_MANAGER_APPROVAL")
    )
    if employee_ids is not None:
        if not employee_ids:
            return 0
        stmt = stmt.where(LeaveRequest.employee_id.in_(list(employee_ids)))

    rows = (await db.execute(stmt.with_for_update(of=LeaveRequest))).all()
    escalated = 0
    for req, emp in rows:
        _, resolved_user, _ = resolve_manager_from_maps(
            emp.id, emp.org_unit_id, unit_map, active_managers
        )
        if resolved_user is None:
            req.status = "PENDING_HR_APPROVAL"
            db.add(
                LeaveApprovalLog(
                    leave_request_id=req.id,
                    actor_user_id=actor_id,
                    from_status="PENDING_MANAGER_APPROVAL",
                    to_status="PENDING_HR_APPROVAL",
                    action_type="AUTO_ESCALATE_NO_MANAGER",
                    comment=f"تصعيد تلقائي للموارد البشرية لعدم وجود مدير مباشر نشط ({reason})",
                )
            )
            escalated += 1
    return escalated


async def detach_manager_on_employee_change(
    db: AsyncSession,
    emp: Employee,
    *,
    actor_id: int | None,
    terminated: bool,
    old_gov: str | None,
    new_gov: str | None,
    old_unit_id: int | None,
    new_unit_id: int | None,
) -> list[str]:
    """
    يُستدعى داخل patch_employee عند إنهاء خدمة موظف أو نقله لمحافظة/مديرية أخرى (المركزية <-> الفرعية):
    يفصل تلقائياً إدارته عن الوحدات غير المتوافقة، يزامن دور MANAGER، ويصعّد الطلبات اليتيمة لـ HR.
    """
    managed_units = (
        await db.scalars(
            select(OrgUnit)
            .where(OrgUnit.manager_employee_id == emp.id)
            .with_for_update()
        )
    ).all()
    if not managed_units:
        return []

    unit_map = {u.id: u for u in (await db.scalars(select(OrgUnit))).all()}
    new_l2 = _directorate_root_id(new_unit_id, unit_map) if new_unit_id else None

    detached_names: list[str] = []
    for u in managed_units:
        should_detach = terminated
        if not should_detach and old_gov != new_gov and u.governorate_code != new_gov:
            should_detach = True
        if not should_detach and old_unit_id != new_unit_id and new_l2 is not None:
            unit_l2 = _directorate_root_id(u.id, unit_map)
            if unit_l2 is not None and unit_l2 != new_l2:
                should_detach = True

        if should_detach:
            u.manager_employee_id = None
            detached_names.append(f"{u.name_ar} ({u.code})")
            log_audit(
                db,
                user_id=actor_id,
                action_type="ORG_MANAGER_ASSIGN",
                target_table="org_units",
                target_record_id=u.id,
                org_unit_id=u.id,
                old_data={"manager_employee_id": emp.id},
                new_data={
                    "manager_employee_id": None,
                    "reason": (
                        "إنهاء خدمة المدير"
                        if terminated
                        else f"نقل المدير من ({old_gov}) إلى ({new_gov})"
                    ),
                },
            )

    if detached_names:
        await db.flush()
        await sync_manager_role(db, emp.id, actor_id)
        await reconcile_pending_manager_requests(
            db,
            actor_id=actor_id,
            reason="نقل/إنهاء خدمة المدير المباشر",
        )
    return detached_names