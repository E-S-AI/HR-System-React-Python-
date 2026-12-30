from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.attendance import router as attendance_router
from app.api.audit_logs import router as audit_logs_router
from app.api.auth import router as auth_router
from app.api.dashboard import router as dashboard_router
from app.api.documents import router as documents_router
from app.api.employee_files import router as employee_files_router
from app.api.employees import router as employees_router
from app.api.exports import router as exports_router
from app.api.imports import router as imports_router
from app.api.leave_balances import router as leave_balances_router
from app.api.leave_forms import router as leave_forms_router
from app.api.leave_policy import router as leave_policy_router
from app.api.leave_requests import router as leave_requests_router
from app.api.lookups import router as lookups_router
from app.api.org import router as org_router
from app.api.public_holidays import router as public_holidays_router
from app.api.users import router as users_router
from app.api.work_schedules import router as work_schedules_router
from app.core.config import settings
from app.core.database import get_db
from app.core.errors import register_exception_handlers
from app.core.scheduler import scheduler_lifespan
from app.core.security_middleware import SecurityHardeningMiddleware

app = FastAPI(
    title="نظام الموارد البشرية المركزي",
    description=(
        "Central HR management system for employees, leaves, schedules and assignments. "
        "All user-facing messages are in Arabic; API field codes remain in English."
    ),
    # إخفاء Swagger / ReDoc / OpenAPI تلقائياً في بيئة الإنتاج
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
    lifespan=scheduler_lifespan,
)
register_exception_handlers(app)

app.add_middleware(SecurityHardeningMiddleware)

cors_kwargs = {
    "allow_origins": settings.cors_origin_list,
    "allow_credentials": True,
    "allow_methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    "allow_headers": ["Authorization", "Content-Type", "Accept"],
}
if not settings.is_production:
    cors_kwargs["allow_origin_regex"] = (
        r"https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?"
    )

app.add_middleware(CORSMiddleware, **cors_kwargs)

app.include_router(employees_router)
app.include_router(employee_files_router)
app.include_router(auth_router)
app.include_router(users_router)
app.include_router(org_router)
app.include_router(imports_router)
app.include_router(lookups_router)
app.include_router(exports_router)
app.include_router(work_schedules_router)
app.include_router(leave_balances_router)
app.include_router(leave_requests_router)
app.include_router(leave_forms_router)
app.include_router(public_holidays_router)
app.include_router(dashboard_router)
app.include_router(attendance_router)
app.include_router(audit_logs_router)
app.include_router(leave_policy_router)
app.include_router(documents_router)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/health/db")
async def health_db(db: AsyncSession = Depends(get_db)):
    # لا نكشف إصدار PostgreSQL الدقيق لتقليل المعلومات المتاحة للمهاجمين
    await db.execute(text("SELECT 1"))
    return {"db": "ok"}
