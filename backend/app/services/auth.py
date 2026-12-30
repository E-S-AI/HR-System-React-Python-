from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import DUMMY_HASH, decrypt_text, verify_secret, verify_totp
from app.core.security_store import mark_totp_used
from app.models import User
from app.services.audit import log_audit
from app.services.users import requires_2fa

MAX_ATTEMPTS = 5
LOCK_MINUTES = 15


def _invalid() -> HTTPException:
    return HTTPException(status_code=401, detail="بيانات الدخول غير صحيحة")


async def authenticate(
    db: AsyncSession,
    phone_number: str,
    password: str,
    pin: str | None,
    otp: str | None,
    client_ip: str | None = None,
) -> tuple[User, str]:
    user = await db.scalar(
        select(User).where(User.phone_number == phone_number).with_for_update()
    )
    if user is None:
        await verify_secret(DUMMY_HASH, password)
        log_audit(
            db,
            user_id=None,
            action_type="LOGIN_FAILED",
            target_table="users",
            new_data={"phone": phone_number[-4:], "ip": client_ip, "reason": "not_found"},
        )
        await db.commit()
        raise _invalid()

    now = datetime.now(timezone.utc)
    if not user.is_active:
        log_audit(
            db,
            user_id=user.id,
            action_type="LOGIN_FAILED",
            target_table="users",
            target_record_id=user.id,
            new_data={"ip": client_ip, "reason": "inactive"},
        )
        await db.commit()
        raise _invalid()

    if user.locked_until and user.locked_until > now:
        log_audit(
            db,
            user_id=user.id,
            action_type="LOGIN_FAILED",
            target_table="users",
            target_record_id=user.id,
            new_data={"ip": client_ip, "reason": "locked"},
        )
        await db.commit()
        raise HTTPException(
            status_code=423,
            detail="الحساب مقفل مؤقتاً بسبب محاولات خاطئة، حاول لاحقاً أو راجع الموارد البشرية",
        )

    ok = await verify_secret(user.password_hash, password)
    used_totp_replay = False
    if ok:
        if user.require_google_auth:
            secret = (
                decrypt_text(user.google_auth_secret_encrypted)
                if user.google_auth_secret_encrypted
                else None
            )
            ok = otp is not None and secret is not None and verify_totp(secret, otp)
            if ok and otp is not None:
                # منع إعادة استخدام نفس رمز OTP خلال 90 ثانية (Replay Attack)
                fresh = await mark_totp_used(user.id, otp, ttl_seconds=90)
                if not fresh:
                    ok = False
                    used_totp_replay = True
        else:
            ok = (
                pin is not None
                and user.static_login_pin_hash is not None
                and await verify_secret(user.static_login_pin_hash, pin)
            )

    if not ok:
        user.failed_login_attempts += 1
        locked_now = False
        if user.failed_login_attempts >= MAX_ATTEMPTS:
            user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
            user.failed_login_attempts = 0
            locked_now = True
        log_audit(
            db,
            user_id=user.id,
            action_type="LOGIN_FAILED",
            target_table="users",
            target_record_id=user.id,
            new_data={
                "ip": client_ip,
                "reason": "totp_replay" if used_totp_replay else "bad_credentials",
                "locked_now": locked_now,
            },
        )
        await db.commit()
        if used_totp_replay:
            raise HTTPException(
                status_code=401,
                detail="تم استخدام رمز التحقق هذا مسبقاً، يرجى انتظار الرمز التالي.",
            )
        raise _invalid()

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now
    log_audit(
        db,
        user_id=user.id,
        action_type="LOGIN_SUCCESS",
        target_table="users",
        target_record_id=user.id,
        new_data={"ip": client_ip},
    )
    await db.commit()

    # حساب إداري لم يفعّل Google Authenticator بعد => توكن للتفعيل فقط
    scope = "enroll" if requires_2fa(user) and not user.require_google_auth else "full"
    return user, scope
