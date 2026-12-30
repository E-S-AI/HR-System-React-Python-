import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.cache import cache_get_json, cache_set_json
from app.api.deps import get_current_user, get_enrolling_user
from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_access_token
from app.core.security_middleware import get_client_ip
from app.core.security_store import revoke_token, token_fingerprint
from app.models import Employee, User
from app.schemas.auth import (
    LoginRequest,
    MeResponse,
    TokenResponse,
    TwoFAConfirm,
    TwoFASetupResponse,
)
from app.services import twofa
from app.services.audit import log_audit
from app.services.auth import authenticate

try:
    from app.models import OrgUnit
except ImportError:
    OrgUnit = None

router = APIRouter(prefix="/auth", tags=["auth"])
_bearer_optional = HTTPBearer(auto_error=False)

STAFF_ROLES = {"CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR"}
OTP_PORTAL_ROLES = {"CENTRAL_ADMIN", "CENTRAL_HR", "DIRECTORATE_HR", "MANAGER"}


def _extract_org_level_3_from_raw(raw: dict | None) -> str | None:
    if not isinstance(raw, dict):
        return None
    preferred_keys = (
        "level_3",
        "level3",
        "org_level_3",
        "level_3_name",
        "المستوى التنظيمي الثالث",
        "المستوى الثالث",
        "3",
    )
    for k in preferred_keys:
        val = raw.get(k)
        if isinstance(val, str) and val.strip():
            return val.strip()
    for k, val in raw.items():
        if ("3" in str(k) or "ثالث" in str(k)) and isinstance(val, str) and val.strip():
            return val.strip()
    return None


async def _resolve_org_info(
    db: AsyncSession, emp: Employee
) -> tuple[str | None, str | None]:
    """يرجع (اسم الوحدة المباشرة، المستوى التنظيمي الثالث)."""
    level_3 = _extract_org_level_3_from_raw(emp.org_levels_import_raw)
    unit_name: str | None = None

    if emp.org_unit_id and OrgUnit is not None:
        chain = []
        curr_id = emp.org_unit_id
        if emp.org_unit_id and OrgUnit is not None:
            cache_key = f"org_chain:{emp.org_unit_id}"
            cached = await cache_get_json(cache_key)
            if cached is not None:
                return cached["unit_name"], (level_3 or cached["level_3"])
            await cache_set_json(cache_key, {"unit_name": unit_name, "level_3": level_3}, ttl_seconds=600)
        for _ in range(10):
            if not curr_id:
                break
            unit = await db.get(OrgUnit, curr_id)
            if not unit:
                break
            chain.append(unit)
            curr_id = getattr(unit, "parent_id", None)

        if chain:
            unit_name = getattr(chain[0], "name_ar", None) or getattr(chain[0], "name", None)
            if not level_3:
                for u in chain:
                    lvl = getattr(u, "level", None) or getattr(u, "level_number", None)
                    if lvl == 3:
                        level_3 = getattr(u, "name_ar", None) or getattr(u, "name", None)
                        break
                if not level_3:
                    top_down = list(reversed(chain))
                    target = top_down[2] if len(top_down) >= 3 else chain[0]
                    level_3 = getattr(target, "name_ar", None) or getattr(target, "name", None)

    return unit_name, level_3


@router.post("/login", response_model=TokenResponse)
async def login(
    data: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    client_ip = get_client_ip(request)
    user, scope = await authenticate(
        db,
        data.phone_number.strip(),
        data.password,
        data.pin,
        data.otp,
        client_ip=client_ip,
    )

    uses_otp_portal = user.is_super_admin or bool(
        {r.code for r in user.roles} & OTP_PORTAL_ROLES
    )

    if data.portal == "employee" and uses_otp_portal:
        raise HTTPException(
            status_code=403,
            detail="حسابك إداري أو يحمل صلاحية مدير ويتطلب الدخول عبر Google Authenticator من بوابة الإدارة والمدراء",
        )
    if data.portal == "staff" and not uses_otp_portal:
        raise HTTPException(
            status_code=403,
            detail="هذه البوابة مخصصة للإدارة والمدراء والموارد البشرية فقط، يرجى استخدام بوابة الموظفين",
        )

    return TokenResponse(
        access_token=create_access_token(user.id, scope),
        requires_2fa_enrollment=(scope == "enroll"),
    )


@router.post("/logout", status_code=204)
async def logout(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer_optional),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """إبطال توكن الجلسة الحالية فوراً لمنع إعادة استخدامه بعد تسجيل الخروج."""
    if creds and creds.credentials:
        raw_tok = creds.credentials
        ttl = settings.access_token_minutes * 60 + 60
        try:
            import jwt

            payload = jwt.decode(
                raw_tok,
                settings.secret_key,
                algorithms=["HS256"],
                options={"verify_exp": False},
            )
            exp = payload.get("exp")
            if isinstance(exp, (int, float)):
                ttl = max(60, int(exp - time.time()) + 30)
            jti = payload.get("jti")
            if jti:
                await revoke_token(str(jti), ttl)
        except Exception:
            pass
        await revoke_token(token_fingerprint(raw_tok), ttl)

    log_audit(
        db,
        user_id=user.id,
        action_type="LOGOUT",
        target_table="users",
        target_record_id=user.id,
        new_data={"ip": get_client_ip(request)},
    )
    await db.commit()
    return Response(status_code=204)


@router.get("/me", response_model=MeResponse)
async def me(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    full_name: str | None = None
    org_unit_id: int | None = None
    org_unit_name: str | None = None
    org_level_3: str | None = None
    job_title_name: str | None = None
    work_start_date = None
    governorate_code: str | None = None

    if user.employee_id is not None:
        emp = await db.get(Employee, user.employee_id)
        if emp is not None:
            parts = [p.strip() for p in (emp.first_name, emp.father_name, emp.last_name) if p and p.strip()]
            full_name = (emp.full_name_spaced or "").strip() or " ".join(parts) or None
            org_unit_id = emp.org_unit_id
            org_unit_name, org_level_3 = await _resolve_org_info(db, emp)
            job_title_name = emp.job_title_name or emp.central_agency_job_title
            work_start_date = emp.work_start_date or emp.ministry_start_date or emp.state_start_date
            governorate_code = emp.governorate_code
    if governorate_code is None:
        from app.services.scope import get_scope

        scope = await get_scope(db, user)
        if scope is not None and scope.governorates:
            governorate_code = ", ".join(sorted(scope.governorates))
    return MeResponse(
        id=user.id,
        phone_number=user.phone_number,
        employee_id=user.employee_id,
        is_super_admin=user.is_super_admin,
        roles=[r.code for r in user.roles],
        full_name=full_name,
        org_unit_id=org_unit_id,
        org_unit_name=org_unit_name,
        org_level_3=org_level_3,
        job_title_name=job_title_name,
        work_start_date=work_start_date,
        governorate_code=governorate_code,
    )


@router.post("/2fa/setup", response_model=TwoFASetupResponse)
async def setup_2fa(user: User = Depends(get_enrolling_user)):
    return twofa.begin_setup(user)


@router.post("/2fa/confirm", response_model=TokenResponse)
async def confirm_2fa(
    data: TwoFAConfirm,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_enrolling_user),
):
    await twofa.confirm_setup(db, user, data.setup_token, data.code)
    return TokenResponse(access_token=create_access_token(user.id, "full"))
