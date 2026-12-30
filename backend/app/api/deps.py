import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decode_access_token
from app.core.security_store import (
    get_user_revoked_before,
    is_token_revoked,
    token_fingerprint,
)
from app.models import User
from app.services.users import requires_2fa

bearer = HTTPBearer(auto_error=False)


async def _load(creds: HTTPAuthorizationCredentials | None, db: AsyncSession):
    unauthorized = HTTPException(status_code=401, detail="يجب تسجيل الدخول")
    if creds is None:
        raise unauthorized

    raw_token = creds.credentials
    decoded = decode_access_token(raw_token)
    if decoded is None:
        raise unauthorized
    user_id, scope = decoded

    # 1) التحقق من إبطال التوكن (بعد تسجيل الخروج)
    if await is_token_revoked(token_fingerprint(raw_token)):
        raise HTTPException(
            status_code=401,
            detail="انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً",
        )

    # 2) قراءة jti و iat بعد التحقق من التوقيع في decode_access_token
    payload: dict = {}
    try:
        payload = jwt.decode(raw_token, options={"verify_signature": False})
    except Exception:
        payload = {}

    jti = payload.get("jti")
    if jti and await is_token_revoked(str(jti)):
        raise HTTPException(
            status_code=401,
            detail="انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً",
        )

    revoked_before = await get_user_revoked_before(user_id)
    iat = payload.get("iat")
    if revoked_before and isinstance(iat, (int, float)) and int(iat) <= revoked_before:
        raise HTTPException(
            status_code=401,
            detail="تم تحديث بيانات الأمان، يرجى تسجيل الدخول مجدداً",
        )

    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise unauthorized
    return user, scope


async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: AsyncSession = Depends(get_db),
) -> User:
    user, scope = await _load(creds, db)
    # نفحص حالة الحساب من القاعدة لا من التوكن فقط (يغطي إعادة تعيين المصادقة)
    if scope != "full" or (requires_2fa(user) and not user.require_google_auth):
        raise HTTPException(
            status_code=403,
            detail="يجب تفعيل Google Authenticator أولاً قبل متابعة العمل",
        )
    return user


async def get_enrolling_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: AsyncSession = Depends(get_db),
) -> User:
    user, _ = await _load(creds, db)
    return user


def require_roles(*codes: str):
    async def checker(user: User = Depends(get_current_user)) -> User:
        if user.is_super_admin or {r.code for r in user.roles} & set(codes):
            return user
        raise HTTPException(status_code=403, detail="لا تملك صلاحية لهذه العملية")

    return checker