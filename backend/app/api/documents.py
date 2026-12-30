import re
import uuid
from datetime import date, datetime
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_roles
from app.core.config import settings
from app.core.database import get_db
from app.models import Employee, User
from app.models.hr_policy_docs import HrDocument
from app.services.audit import log_audit
from app.core.cache import cache_delete_prefix, cache_get_json, cache_set_json


router = APIRouter(prefix="/documents", tags=["documents"])
central_hr = require_roles("CENTRAL_ADMIN", "CENTRAL_HR")
MAX_DOC_BYTES = 15 * 1024 * 1024  # 15 MB


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    category: str
    title: str
    document_number: str | None
    issue_date: date | None
    summary: str | None
    has_file: bool = False
    original_filename: str | None
    target_governorate_code: str | None
    is_pinned: bool
    created_at: datetime


def _to_read(doc: HrDocument) -> DocumentRead:
    return DocumentRead(
        id=doc.id,
        category=doc.category,
        title=doc.title,
        document_number=doc.document_number,
        issue_date=doc.issue_date,
        summary=doc.summary,
        has_file=bool(doc.file_path),
        original_filename=doc.original_filename,
        target_governorate_code=doc.target_governorate_code,
        is_pinned=doc.is_pinned,
        created_at=doc.created_at,
    )


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _safe_doc_abs(rel_path: str) -> Path:
    base = (Path(settings.upload_dir).resolve() / "hr_documents").resolve()
    target = (Path(settings.upload_dir).resolve() / rel_path).resolve()
    if base not in target.parents:
        raise HTTPException(status_code=404, detail="الملف غير موجود")
    return target


def _clean_filename(name: str | None, fallback: str) -> str:
    if not name:
        return fallback
    clean = re.sub(r'[\\/:*?"<>|\r\n]+', "_", Path(name).name).strip()
    return (clean[:180] or fallback)


async def _user_gov(db: AsyncSession, user: User) -> str | None:
    if user.employee_id:
        emp = await db.get(Employee, user.employee_id)
        if emp:
            return emp.governorate_code
    return None


@router.get("", response_model=list[DocumentRead])
async def list_documents(
    category: Literal["POLICY", "CIRCULAR"] | None = Query(default=None),
    search: str | None = Query(default=None, max_length=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    is_central = user.is_super_admin or bool(
        {r.code for r in user.roles} & {"CENTRAL_ADMIN", "CENTRAL_HR"}
    )
    gov = None if is_central else await _user_gov(db, user)

    has_search = bool(search and search.strip())
    cache_key = f"docs:{category or 'all'}:{'central' if is_central else (gov or 'all')}"

    if not has_search:
        cached = await cache_get_json(cache_key)
        if cached is not None:
            return cached

    stmt = (
        select(HrDocument)
        .where(HrDocument.is_active.is_(True))
        .order_by(
            HrDocument.is_pinned.desc(),
            HrDocument.issue_date.desc().nullslast(),
            HrDocument.id.desc(),
        )
    )
    if category:
        stmt = stmt.where(HrDocument.category == category)

    if not is_central:
        if gov:
            stmt = stmt.where(
                or_(
                    HrDocument.target_governorate_code.is_(None),
                    HrDocument.target_governorate_code == gov,
                )
            )
        else:
            stmt = stmt.where(HrDocument.target_governorate_code.is_(None))

    if has_search:
        pat = f"%{_escape_like(search.strip())}%"
        stmt = stmt.where(
            or_(
                HrDocument.title.ilike(pat, escape="\\"),
                HrDocument.document_number.ilike(pat, escape="\\"),
                HrDocument.summary.ilike(pat, escape="\\"),
            )
        )

    rows = (await db.scalars(stmt.limit(300))).all()
    result = [_to_read(d).model_dump(mode="json") for d in rows]

    if not has_search:
        await cache_set_json(cache_key, result, ttl_seconds=300)

    return result

@router.post("", response_model=DocumentRead, status_code=201)
async def create_document(
    category: Literal["POLICY", "CIRCULAR"] = Form(...),
    title: str = Form(..., min_length=3, max_length=300),
    document_number: str | None = Form(default=None, max_length=100),
    issue_date: date | None = Form(default=None),
    summary: str | None = Form(default=None, max_length=2000),
    target_governorate_code: str | None = Form(default=None, max_length=20),
    is_pinned: bool = Form(default=False),
    file: UploadFile | None = File(default=None),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(central_hr),
):
    rel_path: str | None = None
    orig_name: str | None = None

    if file is not None and file.filename:
        content = await file.read(MAX_DOC_BYTES + 1)
        if len(content) > MAX_DOC_BYTES:
            raise HTTPException(status_code=413, detail="حجم الملف يتجاوز 15 ميغابايت")
        if not content.startswith(b"%PDF-"):
            raise HTTPException(status_code=422, detail="يُسمح بملفات PDF صالحة فقط")
        folder = Path(settings.upload_dir).resolve() / "hr_documents"
        folder.mkdir(parents=True, exist_ok=True)
        fname = f"{category.lower()}_{uuid.uuid4().hex[:12]}.pdf"
        (folder / fname).write_bytes(content)
        rel_path = f"hr_documents/{fname}"
        orig_name = _clean_filename(file.filename, fname)

    doc = HrDocument(
        category=category,
        title=title.strip(),
        document_number=(document_number or "").strip() or None,
        issue_date=issue_date,
        summary=(summary or "").strip() or None,
        file_path=rel_path,
        original_filename=orig_name,
        target_governorate_code=(target_governorate_code or "").strip() or None,
        is_pinned=is_pinned,
        created_by_user_id=actor.id,
    )
    db.add(doc)
    await db.flush()
    log_audit(
        db,
        user_id=actor.id,
        action_type="HR_DOCUMENT_CREATE",
        target_table="hr_documents",
        target_record_id=doc.id,
        new_data={
            "category": category,
            "title": doc.title,
            "document_number": doc.document_number,
        },
    )
    await db.commit()
    await cache_delete_prefix("docs:")
    await db.refresh(doc)
    return _to_read(doc)


@router.get("/{doc_id}/file")
async def download_document_file(
    doc_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    doc = await db.get(HrDocument, doc_id)
    if doc is None or not doc.is_active or not doc.file_path:
        raise HTTPException(status_code=404, detail="الملف غير موجود")
    is_central = user.is_super_admin or bool(
        {r.code for r in user.roles} & {"CENTRAL_ADMIN", "CENTRAL_HR"}
    )
    if not is_central and doc.target_governorate_code:
        gov = await _user_gov(db, user)
        if gov != doc.target_governorate_code:
            raise HTTPException(status_code=404, detail="الملف غير موجود")
    abs_path = _safe_doc_abs(doc.file_path)
    if not abs_path.exists():
        raise HTTPException(status_code=404, detail="الملف مفقود على الخادم")
    safe_name = _clean_filename(doc.original_filename, f"document_{doc.id}.pdf")
    return FileResponse(
        abs_path,
        media_type="application/pdf",
        filename=safe_name,
    )


@router.delete("/{doc_id}", status_code=204)
async def delete_document(
    doc_id: int,
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(central_hr),
):
    doc = await db.get(HrDocument, doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="الوثيقة غير موجودة")
    doc.is_active = False
    log_audit(
        db,
        user_id=actor.id,
        action_type="HR_DOCUMENT_DELETE",
        target_table="hr_documents",
        target_record_id=doc.id,
        old_data={"title": doc.title},
    )
    await db.commit()
    await cache_delete_prefix("docs:")
