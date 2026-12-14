from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

import asyncio
import uuid
from pathlib import Path

from app.models import (
    Employee,
    EmployeeAssignment,
    EmployeeQualification,
    EmployeeTraining,
    User,
)
from app.schemas.employee import QualificationIn, TrainingIn
from app.schemas.employee_files import QualificationPatch, TrainingPatch
from app.services.employee_helpers import add_log, locked_employee
from app.services.leave_balances import visible_employee
from app.services.leave_requests import MAX_PAPER_BYTES, paper_abs

_PDF_MAGIC = b"%PDF-"


def _validate_pdf(content: bytes) -> None:
    if not content:
        raise _bad(422, "الملف فارغ")
    if len(content) > MAX_PAPER_BYTES:
        raise _bad(413, "حجم الملف يتجاوز 8 ميغابايت")
    if not content.startswith(_PDF_MAGIC):
        raise _bad(422, "يُسمح برفع ملفات PDF فقط")


async def store_pdf(subdir: str, prefix: str, content: bytes) -> str:
    """ينظّف الملف ويحفظه على القرص ويُرجع المسار النسبي."""
    _validate_pdf(content)
    rel = f"{subdir}/{prefix}_{uuid.uuid4().hex[:12]}.pdf"
    path = paper_abs(rel)
    await asyncio.to_thread(_write_bytes, path, content)
    return rel


def _write_bytes(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)


def resolve_pdf(rel: str | None) -> Path:
    if not rel:
        raise _bad(404, "لا يوجد ملف مرفوع")
    path = paper_abs(rel)
    if not path.exists():
        raise _bad(410, "الملف غير موجود على الخادم")
    return path


def _q_summary(q: EmployeeQualification) -> str:
    return (
        f"#{q.id} {q.qualification_level} | {q.specialization or '-'} | "
        f"{q.issuing_institution or '-'} | {q.graduation_year or '-'} | "
        f"مؤهل التعيين: {'نعم' if q.is_hiring_qualification else 'لا'}"
    )


def _t_summary(t: EmployeeTraining) -> str:
    return (
        f"#{t.id} {t.course_name} | {t.training_provider or '-'} | "
        f"{t.course_date or '-'} | {t.duration_text or '-'}"
    )


def _bad(status: int, detail: str) -> HTTPException:
    return HTTPException(status_code=status, detail=detail)


# ------------------------------------------------------------------ المؤهلات
async def list_qualifications(db: AsyncSession, actor: User, employee_id: int):
    await visible_employee(db, actor, employee_id)
    rows = await db.scalars(
        select(EmployeeQualification)
        .where(EmployeeQualification.employee_id == employee_id)
        .order_by(EmployeeQualification.id)
    )
    return list(rows.all())


async def _clear_hiring(db: AsyncSession, employee_id: int, keep_id: int | None) -> None:
    """يُلغي مؤهل التعيين الحالي قبل تحديد غيره (قيد الفرادة في القاعدة)."""
    stmt = (
        update(EmployeeQualification)
        .where(
            EmployeeQualification.employee_id == employee_id,
            EmployeeQualification.is_hiring_qualification.is_(True),
        )
        .values(is_hiring_qualification=False)
    )
    if keep_id is not None:
        stmt = stmt.where(EmployeeQualification.id != keep_id)
    await db.execute(stmt)


async def add_qualification(
    db: AsyncSession, actor: User, employee_id: int, data: QualificationIn
) -> EmployeeQualification:
    emp = await locked_employee(db, actor, employee_id)
    if data.is_hiring_qualification:
        await _clear_hiring(db, emp.id, None)
    q = EmployeeQualification(
        employee_id=emp.id, created_by_user_id=actor.id, **data.model_dump()
    )
    db.add(q)
    await db.flush()
    add_log(db, emp.id, actor.id, "qualification", None, _q_summary(q))
    await db.commit()
    return q


async def _get_qualification(db, emp_id: int, qid: int) -> EmployeeQualification:
    q = await db.scalar(
        select(EmployeeQualification)
        .where(EmployeeQualification.id == qid, EmployeeQualification.employee_id == emp_id)
        .with_for_update()
    )
    if q is None:
        raise _bad(404, "المؤهل غير موجود")
    return q


async def patch_qualification(
    db: AsyncSession, actor: User, employee_id: int, qid: int, patch: QualificationPatch
) -> EmployeeQualification:
    emp = await locked_employee(db, actor, employee_id)
    q = await _get_qualification(db, emp.id, qid)
    fields = set(patch.model_fields_set)
    if not fields:
        raise _bad(422, "لم تُرسل أي حقول للتعديل")
    if "qualification_level" in fields and patch.qualification_level is None:
        raise _bad(422, "لا يمكن إفراغ المؤهل العلمي")
    if "is_hiring_qualification" in fields and patch.is_hiring_qualification is None:
        raise _bad(422, "قيمة مؤهل التعيين يجب أن تكون true أو false")

    old = _q_summary(q)
    if patch.is_hiring_qualification is True:
        await _clear_hiring(db, emp.id, q.id)
    for f in fields:
        setattr(q, f, getattr(patch, f))
    await db.flush()
    add_log(db, emp.id, actor.id, "qualification", old, _q_summary(q))
    await db.commit()
    return q


async def delete_qualification(
    db: AsyncSession, actor: User, employee_id: int, qid: int
) -> None:
    emp = await locked_employee(db, actor, employee_id)
    q = await _get_qualification(db, emp.id, qid)
    add_log(db, emp.id, actor.id, "qualification", _q_summary(q), None)
    await db.delete(q)
    await db.commit()


# ------------------------------------------------------------------ الدورات
async def list_trainings(db: AsyncSession, actor: User, employee_id: int):
    await visible_employee(db, actor, employee_id)
    rows = await db.scalars(
        select(EmployeeTraining)
        .where(EmployeeTraining.employee_id == employee_id)
        .order_by(EmployeeTraining.id)
    )
    return list(rows.all())


async def add_training(
    db: AsyncSession, actor: User, employee_id: int, data: TrainingIn
) -> EmployeeTraining:
    emp = await locked_employee(db, actor, employee_id)
    t = EmployeeTraining(
        employee_id=emp.id, created_by_user_id=actor.id, **data.model_dump()
    )
    db.add(t)
    await db.flush()
    add_log(db, emp.id, actor.id, "training", None, _t_summary(t))
    await db.commit()
    return t


async def _get_training(db, emp_id: int, tid: int) -> EmployeeTraining:
    t = await db.scalar(
        select(EmployeeTraining)
        .where(EmployeeTraining.id == tid, EmployeeTraining.employee_id == emp_id)
        .with_for_update()
    )
    if t is None:
        raise _bad(404, "الدورة غير موجودة")
    return t


async def patch_training(
    db: AsyncSession, actor: User, employee_id: int, tid: int, patch: TrainingPatch
) -> EmployeeTraining:
    emp = await locked_employee(db, actor, employee_id)
    t = await _get_training(db, emp.id, tid)
    fields = set(patch.model_fields_set)
    if not fields:
        raise _bad(422, "لم تُرسل أي حقول للتعديل")
    if "course_name" in fields and patch.course_name is None:
        raise _bad(422, "لا يمكن إفراغ اسم الدورة")
    old = _t_summary(t)
    for f in fields:
        setattr(t, f, getattr(patch, f))
    await db.flush()
    add_log(db, emp.id, actor.id, "training", old, _t_summary(t))
    await db.commit()
    return t


async def delete_training(db: AsyncSession, actor: User, employee_id: int, tid: int) -> None:
    emp = await locked_employee(db, actor, employee_id)
    t = await _get_training(db, emp.id, tid)
    add_log(db, emp.id, actor.id, "training", _t_summary(t), None)
    await db.delete(t)
    await db.commit()

# ------------------------------------------------------------------ ملفات PDF
async def set_id_card_pdf(
    db: AsyncSession, actor: User, employee_id: int, content: bytes
) -> None:
    emp = await locked_employee(db, actor, employee_id)
    rel = await store_pdf("employee_id_cards", f"emp{emp.id}", content)
    old = emp.id_card_pdf_path
    emp.id_card_pdf_path = rel
    add_log(db, emp.id, actor.id, "id_card_pdf", old, rel)
    await db.commit()
    _cleanup_old(old, rel)


async def get_id_card_pdf(db: AsyncSession, actor: User, employee_id: int) -> Path:
    emp = await visible_employee(db, actor, employee_id)
    return resolve_pdf(emp.id_card_pdf_path)


async def set_qualification_pdf(
    db: AsyncSession, actor: User, employee_id: int, qid: int, content: bytes
) -> None:
    emp = await locked_employee(db, actor, employee_id)
    q = await _get_qualification(db, emp.id, qid)
    rel = await store_pdf("qualification_certs", f"q{q.id}", content)
    old = q.certificate_pdf_path
    q.certificate_pdf_path = rel
    add_log(db, emp.id, actor.id, "qualification_certificate_pdf", old, rel)
    await db.commit()
    _cleanup_old(old, rel)


async def get_qualification_pdf(
    db: AsyncSession, actor: User, employee_id: int, qid: int
) -> Path:
    await visible_employee(db, actor, employee_id)
    q = await db.scalar(
        select(EmployeeQualification).where(
            EmployeeQualification.id == qid,
            EmployeeQualification.employee_id == employee_id,
        )
    )
    if q is None:
        raise _bad(404, "المؤهل غير موجود")
    return resolve_pdf(q.certificate_pdf_path)


async def set_training_pdf(
    db: AsyncSession, actor: User, employee_id: int, tid: int, content: bytes
) -> None:
    emp = await locked_employee(db, actor, employee_id)
    t = await _get_training(db, emp.id, tid)
    rel = await store_pdf("training_certs", f"t{t.id}", content)
    old = t.certificate_pdf_path
    t.certificate_pdf_path = rel
    add_log(db, emp.id, actor.id, "training_certificate_pdf", old, rel)
    await db.commit()
    _cleanup_old(old, rel)


async def get_training_pdf(
    db: AsyncSession, actor: User, employee_id: int, tid: int
) -> Path:
    await visible_employee(db, actor, employee_id)
    t = await db.scalar(
        select(EmployeeTraining).where(
            EmployeeTraining.id == tid,
            EmployeeTraining.employee_id == employee_id,
        )
    )
    if t is None:
        raise _bad(404, "الدورة غير موجودة")
    return resolve_pdf(t.certificate_pdf_path)


async def set_assignment_pdf(
    db: AsyncSession, actor: User, employee_id: int, aid: int, content: bytes
) -> None:
    emp = await locked_employee(db, actor, employee_id)
    a = await db.scalar(
        select(EmployeeAssignment)
        .where(
            EmployeeAssignment.id == aid,
            EmployeeAssignment.employee_id == emp.id,
        )
        .with_for_update()
    )
    if a is None:
        raise _bad(404, "التكليف غير موجود")
    rel = await store_pdf("assignment_decisions", f"a{a.id}", content)
    old = a.decision_pdf_path
    a.decision_pdf_path = rel
    add_log(db, emp.id, actor.id, "assignment_decision_pdf", old, rel)
    await db.commit()
    _cleanup_old(old, rel)


async def get_assignment_pdf(
    db: AsyncSession, actor: User, employee_id: int, aid: int
) -> Path:
    await visible_employee(db, actor, employee_id)
    a = await db.scalar(
        select(EmployeeAssignment).where(
            EmployeeAssignment.id == aid,
            EmployeeAssignment.employee_id == employee_id,
        )
    )
    if a is None:
        raise _bad(404, "التكليف غير موجود")
    return resolve_pdf(a.decision_pdf_path)


def _cleanup_old(old: str | None, new: str) -> None:
    if old and old != new:
        try:
            paper_abs(old).unlink(missing_ok=True)
        except Exception:
            pass
