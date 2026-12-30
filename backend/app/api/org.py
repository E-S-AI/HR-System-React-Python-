from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.cache import cache_delete_prefix
from app.api.deps import require_roles
from app.core.database import get_db
from app.models import OrgUnit, User , Employee
from app.models.org import OrgUnitJobTitle
from app.schemas.org import (
    OrgUnitCreate,
    OrgUnitJobTitleCreate,
    OrgUnitJobTitleRead,
    OrgUnitJobTitleUpdate,
    OrgUnitRead,
    OrgUnitUpdate,
    ScopeCreate,
    ScopeRead,
    OrgUnitManagerAssign, 
    OrgUnitManagerResult
)
from app.services import org as svc
from app.services.scope import get_scope

router = APIRouter(tags=["org"])

admin_only = require_roles("CENTRAL_ADMIN")
hr_or_admin = require_roles("CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR")


@router.post("/org-units", response_model=OrgUnitRead, status_code=201)
async def create_unit(
    data: OrgUnitCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    return await svc.create_org_unit(db, data)


@router.get("/org-units", response_model=list[OrgUnitRead])
async def list_units(
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    stmt = (
        select(OrgUnit, Employee.full_name_spaced)
        .outerjoin(Employee, OrgUnit.manager_employee_id == Employee.id)
        .order_by(OrgUnit.level_number, OrgUnit.id)
    )
    scope = await get_scope(db, actor)
    if scope is not None:
        stmt = stmt.where(scope.org_unit_filter())
    rows = (await db.execute(stmt)).all()
    out: list[OrgUnitRead] = []
    for u, mgr_name in rows:
        item = OrgUnitRead.model_validate(u)
        item.manager_employee_name = mgr_name
        out.append(item)
    return out


@router.put("/org-units/{unit_id}/manager", response_model=OrgUnitManagerResult)
async def set_unit_manager(
    unit_id: int,
    data: OrgUnitManagerAssign,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(admin_only),
):
    res = await svc.assign_org_unit_manager(db, actor, unit_id, data.manager_employee_id)
    unit_read = OrgUnitRead.model_validate(res["unit"])
    unit_read.manager_employee_name = res["manager_employee_name"]
    return OrgUnitManagerResult(
        unit=unit_read,
        escalated_requests=res["escalated_requests"],
        warning=res["warning"],
        needs_2fa_enrollment=res["needs_2fa_enrollment"],
        reverted_to_employee_pin=res["reverted_to_employee_pin"],
        reverted_user_phone=res["reverted_user_phone"],
    )


@router.patch("/org-units/{unit_id}", response_model=OrgUnitRead)
async def update_unit(
    unit_id: int,
    data: OrgUnitUpdate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    return await svc.update_org_unit(db, unit_id, data)


@router.delete("/org-units/{unit_id}", status_code=204)
async def delete_unit(
    unit_id: int,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    await svc.delete_org_unit(db, unit_id)


@router.get("/org-unit-job-titles", response_model=list[OrgUnitJobTitleRead])
async def list_job_titles(
    org_unit_id: int | None = Query(None),
    include_inactive: bool = Query(False),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    stmt = select(OrgUnitJobTitle)
    scope = await get_scope(db, actor)
    if scope is not None:
        if not scope.visible_org_unit_ids:
            return []
        stmt = stmt.where(OrgUnitJobTitle.org_unit_id.in_(list(scope.visible_org_unit_ids)))
    if org_unit_id is not None:
        stmt = stmt.where(OrgUnitJobTitle.org_unit_id == org_unit_id)
    if not include_inactive:
        stmt = stmt.where(OrgUnitJobTitle.is_active.is_(True))
    stmt = stmt.order_by(OrgUnitJobTitle.org_unit_id, OrgUnitJobTitle.id)
    return (await db.scalars(stmt)).all()


@router.post(
    "/org-units/{unit_id}/job-titles",
    response_model=OrgUnitJobTitleRead,
    status_code=201,
)
async def create_unit_job_title(
    unit_id: int,
    data: OrgUnitJobTitleCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    unit = await db.get(OrgUnit, unit_id)
    if not unit:
        raise HTTPException(status_code=404, detail="الوحدة التنظيمية غير موجودة")

    title_clean = " ".join(data.title_ar.strip().split())
    if not title_clean:
        raise HTTPException(status_code=422, detail="المسمى الوظيفي مطلوب")

    loc_clean = (
        " ".join(data.work_location.strip().split())
        if data.work_location and data.work_location.strip()
        else None
    )
    obj = OrgUnitJobTitle(
        org_unit_id=unit_id,
        title_ar=title_clean,
        work_location=loc_clean,
        is_active=data.is_active,
    )
    db.add(obj)
    try:
        await db.commit()
        await cache_delete_prefix("org_chain:")
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail="هذا المسمى الوظيفي مسجل مسبقاً في هذه الوحدة التنظيمية",
        )
    await db.refresh(obj)
    return obj


@router.patch("/org-unit-job-titles/{title_id}", response_model=OrgUnitJobTitleRead)
async def update_unit_job_title(
    title_id: int,
    data: OrgUnitJobTitleUpdate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    obj = await db.get(OrgUnitJobTitle, title_id)
    if not obj:
        raise HTTPException(status_code=404, detail="المسمى الوظيفي غير موجود")

    if data.title_ar is not None:
        cleaned = " ".join(data.title_ar.strip().split())
        if not cleaned:
            raise HTTPException(status_code=422, detail="المسمى الوظيفي لا يمكن أن يكون فارغاً")
        obj.title_ar = cleaned
    if data.work_location is not None:
        obj.work_location = (
            " ".join(data.work_location.strip().split())
            if data.work_location.strip()
            else None
        )
    if data.is_active is not None:
        obj.is_active = data.is_active

    try:
        await db.commit()
        await cache_delete_prefix("org_chain:")
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail="يوجد مسمى وظيفي آخر بنفس الاسم في هذه الوحدة",
        )
    await db.refresh(obj)
    return obj


@router.delete("/org-unit-job-titles/{title_id}", status_code=204)
async def delete_unit_job_title(
    title_id: int,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    obj = await db.get(OrgUnitJobTitle, title_id)
    if not obj:
        raise HTTPException(status_code=404, detail="المسمى الوظيفي غير موجود")
    await db.delete(obj)
    await db.commit()
    await cache_delete_prefix("org_chain:")


@router.get("/org-units/template")
async def org_template(_: User = Depends(hr_or_admin)):
    return Response(
        content=svc.build_org_template(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": "attachment; filename=org_units_template.xlsx"
        },
    )


@router.post("/org-units/import")
async def import_org_units(
    file: UploadFile = File(..., description="ملف Excel بالوحدات التنظيمية"),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    import tempfile
    from pathlib import Path

    suffix = Path(file.filename or "org.xlsx").suffix or ".xlsx"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        MAX_IMPORT_BYTES = 15 * 1024 * 1024
        content = await file.read(MAX_IMPORT_BYTES + 1)
        if len(content) > MAX_IMPORT_BYTES:
            raise HTTPException(status_code=413, detail="حجم الملف يتجاوز 15 ميغابايت")
        tmp.write(content)
        tmp_path = Path(tmp.name)
    try:
        return await svc.import_org_units(db, tmp_path)
    finally:
        tmp_path.unlink(missing_ok=True)


@router.get("/users/{user_id}/scopes", response_model=list[ScopeRead])
async def get_scopes(
    user_id: int, db: AsyncSession = Depends(get_db), _: User = Depends(admin_only)
):
    return await svc.list_scopes(db, user_id)


@router.post("/users/{user_id}/scopes", response_model=ScopeRead, status_code=201)
async def add_scope(
    user_id: int,
    data: ScopeCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    return await svc.add_scope(db, user_id, data)


@router.delete("/users/{user_id}/scopes/{scope_id}", status_code=204)
async def remove_scope(
    user_id: int,
    scope_id: int,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(admin_only),
):
    await svc.delete_scope(db, user_id, scope_id)