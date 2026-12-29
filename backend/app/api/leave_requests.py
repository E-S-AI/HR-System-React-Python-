from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, Response
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models import User
from app.schemas.leave_request import (
    ApprovalLogRead,
    ApproveRequest,
    ExpireResult,
    HRDirectDecisionCreate,
    LeaveRequestCreate,
    LeaveRequestRead,
    RejectRequest,
    ManagerApproveRequest,
)
from app.services import leave_requests as svc

router = APIRouter(prefix="/leave-requests", tags=["leave-requests"])

hr_or_admin = require_roles("CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR")
admin_only = require_roles("CENTRAL_ADMIN")
central_only = require_roles("CENTRAL_ADMIN", "CENTRAL_HR")
manager_role = require_roles("MANAGER", "CENTRAL_ADMIN")
PAPER_TYPES = {".jpg": "image/jpeg", ".png": "image/png", ".pdf": "application/pdf"}


@router.post("", response_model=LeaveRequestRead, status_code=201)
async def create(
    data: LeaveRequestCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    request_id = await svc.create_request(db, user, data)
    return await svc.fetch_read(db, request_id)


@router.get("/mine", response_model=list[LeaveRequestRead])
async def my_requests(
    status: str | None = None,
    year: int | None = None,
    skip: int = 0,
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return await svc.list_mine(db, user, status, year, skip, limit)


@router.get("", response_model=list[LeaveRequestRead])
async def hr_list(
    employee_id: int | None = None,
    status: str | None = None,
    leave_type_code: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    skip: int = 0,
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await svc.list_for_hr(
        db, actor, employee_id, status, leave_type_code, date_from, date_to, skip, limit
    )


@router.post("/hr-decisions", response_model=LeaveRequestRead, status_code=201)
async def create_hr_decision(
    employee_id: int = Form(...),
    leave_type_code: str = Form(...),
    start_date: date = Form(...),
    end_date: date = Form(...),
    hr_decision_number: str = Form(...),
    reason: str | None = Form(None),
    notes: str | None = Form(None),
    file: UploadFile = File(..., description="صورة القرار الورقي (JPG/PNG/PDF)"),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    """تسجيل إجازة بقرار (UNPAID, SICK, MARRIAGE, DEATH, HAJJ) معتمدة مباشرة دون خصم."""
    try:
        data = HRDirectDecisionCreate(
            employee_id=employee_id,
            leave_type_code=leave_type_code,
            start_date=start_date,
            end_date=end_date,
            hr_decision_number=hr_decision_number,
            reason=reason,
            notes=notes,
        )
    except ValidationError as exc:
        raise RequestValidationError(exc.errors(include_url=False))
    content = await file.read(svc.MAX_PAPER_BYTES + 1)
    request_id = await svc.create_hr_decision(db, actor, data, content)
    return await svc.fetch_read(db, request_id)


@router.post("/maintenance/expire-overdue", response_model=ExpireResult)
async def expire_overdue(
    db: AsyncSession = Depends(get_db), _: User = Depends(admin_only)
):
    return ExpireResult(rejected=await svc.auto_reject_overdue(db))


@router.get("/export.xlsx")
async def export_leave_requests(
    employee_id: int | None = None,
    status: str | None = None,
    leave_type_code: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(central_only),
):
    """تصدير سجل الإجازات والمهمات بصيغة Excel — حصراً لمسؤول النظام المركزي والموارد البشرية المركزية."""
    content = await svc.build_leave_requests_export(
        db, actor, employee_id, status, leave_type_code, date_from, date_to
    )
    fname = f"leaves_export_{date.today().isoformat()}.xlsx"
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={fname}"},
    )

@router.get("/team", response_model=list[LeaveRequestRead])
async def team_requests(
    view: str = Query("pending", description="pending | approved | rejected | all"),
    skip: int = 0,
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(manager_role),
):
    if view not in ("pending", "approved", "rejected", "all"):
        view = "pending"
    return await svc.list_for_manager(db, actor, view, skip, limit)


@router.post("/{request_id}/manager-approve", response_model=LeaveRequestRead)
async def manager_approve(
    request_id: int,
    data: ManagerApproveRequest,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(manager_role),
):
    await svc.manager_decide(db, actor, request_id, True, data.notes)
    return await svc.fetch_read(db, request_id)


@router.post("/{request_id}/manager-reject", response_model=LeaveRequestRead)
async def manager_reject(
    request_id: int,
    data: RejectRequest,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(manager_role),
):
    await svc.manager_decide(db, actor, request_id, False, data.notes)
    return await svc.fetch_read(db, request_id)

@router.get("/{request_id}", response_model=LeaveRequestRead)
async def get_one(
    request_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await svc.get_visible(db, user, request_id)
    return await svc.fetch_read(db, request_id)


@router.get("/{request_id}/logs", response_model=list[ApprovalLogRead])
async def logs(
    request_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await svc.get_visible(db, user, request_id)
    return await svc.list_logs(db, request_id)


@router.get("/{request_id}/paper")
async def download_paper(
    request_id: int,
    inline: bool = Query(False, description="true لعرض الملف داخل المتصفح"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    req = await svc.get_visible(db, user, request_id)
    if not req.paper_attachment_path:
        raise HTTPException(status_code=404, detail="لا توجد ورقة مرفوعة")
    path = svc.paper_abs(req.paper_attachment_path)
    if not path.exists():
        raise HTTPException(status_code=410, detail="ملف الورقة غير موجود على الخادم")
    return FileResponse(
        path,
        media_type=PAPER_TYPES.get(path.suffix.lower(), "application/octet-stream"),
        filename=f"leave_{req.id}{path.suffix}",
        content_disposition_type="inline" if inline else "attachment",
    )


@router.post("/{request_id}/paper", response_model=LeaveRequestRead)
async def upload_paper(
    request_id: int,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    content = await file.read(svc.MAX_PAPER_BYTES + 1)
    await svc.upload_paper(db, user, request_id, content)
    return await svc.fetch_read(db, request_id)


@router.post("/{request_id}/cancel", response_model=LeaveRequestRead)
async def cancel(
    request_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await svc.cancel_request(db, user, request_id)
    return await svc.fetch_read(db, request_id)


@router.post("/{request_id}/approve", response_model=LeaveRequestRead)
async def approve(
    request_id: int,
    data: ApproveRequest,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.hr_decide(db, actor, request_id, True, data.notes, data.decision_number)
    return await svc.fetch_read(db, request_id)


@router.post("/{request_id}/reject", response_model=LeaveRequestRead)
async def reject(
    request_id: int,
    data: RejectRequest,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.hr_decide(db, actor, request_id, False, data.notes, None)
    return await svc.fetch_read(db, request_id)