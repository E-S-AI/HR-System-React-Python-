from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.core.database import get_db
from app.models import Employee, User
from app.schemas.user import (
    BulkUserCreateRequest,
    BulkUserCreateResult,
    PasswordReset,
    PhoneUpdate,
    PinResetResponse,
    StaffCreate,
    StatusUpdate,
    UserCreate,
    UserCreated,
    UserDeleteResult,
    UserRead,
)
from app.services import users as svc
from app.services.scope import get_scope

router = APIRouter(prefix="/users", tags=["users"])

hr_or_admin = require_roles("CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR")
admin_only = require_roles("CENTRAL_ADMIN")


def to_read(
    u: User,
    employee_name: str | None = None,
    employee_code: str | None = None,
) -> UserRead:
    return UserRead(
        id=u.id,
        phone_number=u.phone_number,
        employee_id=u.employee_id,
        employee_name=employee_name,
        employee_code=employee_code,
        is_active=u.is_active,
        locked_until=u.locked_until,
        last_login_at=u.last_login_at,
        roles=[r.code for r in u.roles],
    )


@router.post("", response_model=UserCreated, status_code=201)
async def create_account(
    data: UserCreate,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    user, pin = await svc.create_employee_account(db, actor, data)
    return UserCreated(
        id=user.id,
        phone_number=user.phone_number,
        employee_id=user.employee_id,
        static_pin=pin,
    )


@router.post("/staff", response_model=UserCreated, status_code=201)
async def create_staff(
    data: StaffCreate,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(admin_only),
):
    user, pin = await svc.create_staff_account(db, actor, data)
    return UserCreated(
        id=user.id,
        phone_number=user.phone_number,
        employee_id=user.employee_id,
        static_pin=pin,
    )


@router.post("/bulk-create", response_model=BulkUserCreateResult)
async def bulk_create_accounts(
    data: BulkUserCreateRequest,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    """إنشاء حسابات دفعة واحدة لكل الموظفين النشطين بلا حساب ضمن النطاق (مع معاينة وتصدير Excel)."""
    return await svc.bulk_create_employee_accounts(db, actor, data)


@router.get("", response_model=list[UserRead])
async def list_users(
    skip: int = 0,
    limit: int = Query(100, le=500),
    search: str | None = None,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    from sqlalchemy import and_, or_
    from app.core.text import to_ascii_digits
    from app.services.arabic_search import escape_like, name_search_conditions

    stmt = (
        select(User, Employee.full_name_spaced, Employee.employee_code)
        .outerjoin(Employee, User.employee_id == Employee.id)
        .where(~User.phone_number.startswith("del_"))
        .order_by(User.id)
    )
    scope = await get_scope(db, actor)
    if scope is not None:
        stmt = stmt.where(User.employee_id.is_not(None), scope.employee_filter())

    if search and search.strip():
        s = to_ascii_digits(search).strip()
        pat = f"%{escape_like(s)}%"
        name_conds = name_search_conditions(s, Employee.full_name_spaced)
        or_clauses = [
            User.phone_number.ilike(pat, escape="\\"),
            Employee.employee_code.ilike(pat, escape="\\"),
            Employee.national_id.ilike(pat, escape="\\"),
            Employee.biometric_code.ilike(pat, escape="\\"),
        ]
        if name_conds:
            or_clauses.append(and_(*name_conds))
        stmt = stmt.where(or_(*or_clauses))

    rows = (await db.execute(stmt.offset(skip).limit(limit))).all()
    return [to_read(u, emp_name, emp_code) for u, emp_name, emp_code in rows]


@router.patch("/{user_id}/phone", response_model=UserRead)
async def update_phone(
    user_id: int,
    data: PhoneUpdate,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    user, emp_name, emp_code = await svc.update_phone(
        db, actor, user_id, data.phone_number, data.sync_employee_phone
    )
    return to_read(user, emp_name, emp_code)


@router.delete("/{user_id}", response_model=UserDeleteResult)
async def delete_user(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    mode, message = await svc.delete_account(db, actor, user_id)
    return UserDeleteResult(id=user_id, mode=mode, message=message)


@router.post("/{user_id}/reset-password", status_code=204)
async def reset_password(
    user_id: int,
    data: PasswordReset,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.reset_password(db, actor, user_id, data.new_password)


@router.post("/{user_id}/reset-pin", response_model=PinResetResponse)
async def reset_pin(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return PinResetResponse(static_pin=await svc.reset_pin(db, actor, user_id))


@router.post("/{user_id}/reset-2fa", response_model=PinResetResponse)
async def reset_2fa(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(admin_only),
):
    return PinResetResponse(static_pin=await svc.reset_2fa(db, actor, user_id))


@router.post("/{user_id}/unlock", status_code=204)
async def unlock(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.unlock(db, actor, user_id)


@router.patch("/{user_id}/status", response_model=UserRead)
async def update_status(
    user_id: int,
    data: StatusUpdate,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return to_read(await svc.set_active(db, actor, user_id, data.is_active))
