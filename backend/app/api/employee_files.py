from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.core.database import get_db
from app.models import User
from app.schemas.employee import (
    QualificationIn,
    QualificationRead,
    TrainingIn,
    TrainingRead,
)
from app.schemas.employee_files import (
    AssignmentEnd,
    AssignmentInput,
    AssignmentRead,
    QualificationPatch,
    TrainingPatch,
)
from app.services import assignments as assign_svc
from app.services import employee_files as svc
from app.services.leave_requests import MAX_PAPER_BYTES

router = APIRouter(prefix="/employees", tags=["employee-files"])

hr_or_admin = require_roles("CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR")


def _pdf_response(path, filename: str, inline: bool = False) -> FileResponse:
    return FileResponse(
        path,
        media_type="application/pdf",
        filename=filename,
        content_disposition_type="inline" if inline else "attachment",
    )


# ---------------------------------------------------------------- المؤهلات
@router.get("/{employee_id}/qualifications", response_model=list[QualificationRead])
async def list_qualifications(
    employee_id: int, db: AsyncSession = Depends(get_db), actor: User = Depends(hr_or_admin)
):
    return await svc.list_qualifications(db, actor, employee_id)


@router.post(
    "/{employee_id}/qualifications", response_model=QualificationRead, status_code=201
)
async def add_qualification(
    employee_id: int,
    data: QualificationIn,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await svc.add_qualification(db, actor, employee_id, data)


@router.patch(
    "/{employee_id}/qualifications/{qualification_id}", response_model=QualificationRead
)
async def patch_qualification(
    employee_id: int,
    qualification_id: int,
    data: QualificationPatch,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await svc.patch_qualification(db, actor, employee_id, qualification_id, data)


@router.delete("/{employee_id}/qualifications/{qualification_id}", status_code=204)
async def delete_qualification(
    employee_id: int,
    qualification_id: int,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.delete_qualification(db, actor, employee_id, qualification_id)


# ---------------------------------------------------------------- الدورات
@router.get("/{employee_id}/trainings", response_model=list[TrainingRead])
async def list_trainings(
    employee_id: int, db: AsyncSession = Depends(get_db), actor: User = Depends(hr_or_admin)
):
    return await svc.list_trainings(db, actor, employee_id)


@router.post("/{employee_id}/trainings", response_model=TrainingRead, status_code=201)
async def add_training(
    employee_id: int,
    data: TrainingIn,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await svc.add_training(db, actor, employee_id, data)


@router.patch("/{employee_id}/trainings/{training_id}", response_model=TrainingRead)
async def patch_training(
    employee_id: int,
    training_id: int,
    data: TrainingPatch,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await svc.patch_training(db, actor, employee_id, training_id, data)


@router.delete("/{employee_id}/trainings/{training_id}", status_code=204)
async def delete_training(
    employee_id: int,
    training_id: int,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.delete_training(db, actor, employee_id, training_id)


# ---------------------------------------------------------------- التكليفات
@router.get("/{employee_id}/assignments", response_model=list[AssignmentRead])
async def list_assignments(
    employee_id: int, db: AsyncSession = Depends(get_db), actor: User = Depends(hr_or_admin)
):
    return await assign_svc.list_assignments(db, actor, employee_id)


@router.post("/{employee_id}/assignments", response_model=AssignmentRead, status_code=201)
async def start_assignment(
    employee_id: int,
    data: AssignmentInput,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await assign_svc.start_assignment(db, actor, employee_id, data)


@router.post("/{employee_id}/assignments/renew", response_model=AssignmentRead, status_code=201)
async def renew_assignment(
    employee_id: int,
    data: AssignmentInput,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await assign_svc.renew_assignment(db, actor, employee_id, data)


@router.post("/{employee_id}/assignments/end", response_model=AssignmentRead, status_code=201)
async def end_assignment(
    employee_id: int,
    data: AssignmentEnd,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await assign_svc.end_assignment(db, actor, employee_id, data)

# ---------------------------------------------------------------- ملفات PDF
async def _read_upload(file: UploadFile) -> bytes:
    return await file.read(MAX_PAPER_BYTES + 1)


@router.post("/{employee_id}/id-card-pdf", status_code=204)
async def upload_id_card_pdf(
    employee_id: int,
    file: UploadFile = File(..., description="صورة الهوية (PDF فقط)"),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.set_id_card_pdf(db, actor, employee_id, await _read_upload(file))


@router.get("/{employee_id}/id-card-pdf")
async def download_id_card_pdf(
    employee_id: int,
    inline: bool = Query(False, description="true لعرض الملف داخل المتصفح"),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    path = await svc.get_id_card_pdf(db, actor, employee_id)
    return _pdf_response(path, f"id_card_{employee_id}.pdf", inline)


@router.post("/{employee_id}/qualifications/{qualification_id}/pdf", status_code=204)
async def upload_qualification_pdf(
    employee_id: int,
    qualification_id: int,
    file: UploadFile = File(..., description="صورة الشهادة (PDF فقط)"),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.set_qualification_pdf(
        db, actor, employee_id, qualification_id, await _read_upload(file)
    )


@router.get("/{employee_id}/qualifications/{qualification_id}/pdf")
async def download_qualification_pdf(
    employee_id: int,
    qualification_id: int,
    inline: bool = Query(False, description="true لعرض الملف داخل المتصفح"),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    path = await svc.get_qualification_pdf(db, actor, employee_id, qualification_id)
    return _pdf_response(path, f"qualification_{qualification_id}.pdf", inline)


@router.post("/{employee_id}/trainings/{training_id}/pdf", status_code=204)
async def upload_training_pdf(
    employee_id: int,
    training_id: int,
    file: UploadFile = File(..., description="صورة شهادة الدورة (PDF فقط)"),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.set_training_pdf(
        db, actor, employee_id, training_id, await _read_upload(file)
    )


@router.get("/{employee_id}/trainings/{training_id}/pdf")
async def download_training_pdf(
    employee_id: int,
    training_id: int,
    inline: bool = Query(False, description="true لعرض الملف داخل المتصفح"),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    path = await svc.get_training_pdf(db, actor, employee_id, training_id)
    return _pdf_response(path, f"training_{training_id}.pdf", inline)


@router.post("/{employee_id}/assignments/{assignment_id}/pdf", status_code=204)
async def upload_assignment_pdf(
    employee_id: int,
    assignment_id: int,
    file: UploadFile = File(..., description="صورة قرار التكليف/النقل (PDF فقط)"),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    await svc.set_assignment_pdf(
        db, actor, employee_id, assignment_id, await _read_upload(file)
    )


@router.get("/{employee_id}/assignments/{assignment_id}/pdf")
async def download_assignment_pdf(
    employee_id: int,
    assignment_id: int,
    inline: bool = Query(False, description="true لعرض الملف داخل المتصفح"),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    path = await svc.get_assignment_pdf(db, actor, employee_id, assignment_id)
    return _pdf_response(path, f"assignment_{assignment_id}.pdf", inline)
