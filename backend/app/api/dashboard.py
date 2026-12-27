from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.core.database import get_db
from app.models import User
from app.schemas.dashboard import DashboardSummary, StatusTrackingSummary
from app.services.dashboard import get_dashboard_summary, get_status_tracking

router = APIRouter(prefix="/dashboard", tags=["dashboard"])
hr_or_admin = require_roles("CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR")


@router.get("/summary", response_model=DashboardSummary)
async def summary(
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await get_dashboard_summary(db, actor)


@router.get("/status-tracking", response_model=StatusTrackingSummary)
async def status_tracking(
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    governorate_code: str | None = Query(default=None),
    org_unit_id: int | None = Query(default=None),
    field_name: str | None = Query(default=None),
    status_value: str | None = Query(default=None),
    limit: int = Query(default=200, le=1000),
    db: AsyncSession = Depends(get_db),
    actor: User = Depends(hr_or_admin),
):
    return await get_status_tracking(
        db,
        actor,
        date_from=date_from,
        date_to=date_to,
        governorate_code=governorate_code,
        org_unit_id=org_unit_id,
        field_name=field_name,
        status_value=status_value,
        limit=limit,
    )