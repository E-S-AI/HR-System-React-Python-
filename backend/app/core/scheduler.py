import asyncio
import contextlib
import logging

from sqlalchemy import text

from app.core.config import settings
from app.core.database import SessionLocal
from app.services.attendance_sync import sync_from_platform_api
from app.services.audit import log_audit
from app.services.leave_requests import auto_reject_overdue

logger = logging.getLogger(__name__)
_MAINT_LOCK_KEY = 8421901  # قفل موحّد للصيانة بين كل الـ workers
_SYNC_LOCK_KEY = 8421902   # قفل موحّد لمزامنة البصمة بين كل الـ workers


async def run_maintenance_once() -> int:
    """ينفذ دورة صيانة واحدة: رفض الطلبات المتجاوزة لمهلة 72 ساعة دون رفع الورقة."""
    async with SessionLocal() as db:
        rejected = await auto_reject_overdue(db)
        if rejected > 0:
            log_audit(
                db,
                user_id=None,
                action_type="AUTO_REJECT_72H_RUN",
                target_table="leave_requests",
                new_data={"rejected_count": rejected},
            )
            await db.commit()
            logger.info("Auto-rejected %d overdue leave requests", rejected)
        return rejected


async def _run_maintenance_with_lock() -> None:
    async with SessionLocal() as lock_db:
        acquired = await lock_db.scalar(
            text("SELECT pg_try_advisory_lock(:k)"), {"k": _MAINT_LOCK_KEY}
        )
        if not acquired:
            return
        try:
            await run_maintenance_once()
        finally:
            await lock_db.execute(
                text("SELECT pg_advisory_unlock(:k)"), {"k": _MAINT_LOCK_KEY}
            )


async def _run_attendance_sync_with_lock() -> None:
    if not settings.attendance_sync_enabled or not settings.attendance_api_token:
        return
    async with SessionLocal() as lock_db:
        acquired = await lock_db.scalar(
            text("SELECT pg_try_advisory_lock(:k)"), {"k": _SYNC_LOCK_KEY}
        )
        if not acquired:
            return
        try:
            async with SessionLocal() as db:
                res = await sync_from_platform_api(db)
                logger.info("Auto attendance API sync done: %s", res)
        finally:
            await lock_db.execute(
                text("SELECT pg_advisory_unlock(:k)"), {"k": _SYNC_LOCK_KEY}
            )


async def _maintenance_loop() -> None:
    while True:
        try:
            await _run_maintenance_with_lock()
        except Exception:
            logger.exception("Background maintenance cycle failed")
        await asyncio.sleep(600)


async def _attendance_sync_loop() -> None:
    interval_min = max(1, int(settings.attendance_sync_interval_minutes or 10))
    if settings.attendance_sync_enabled and settings.attendance_api_token:
        logger.info(
            "Automatic biometric attendance sync ENABLED (every %d minutes, lookback %d days)",
            interval_min,
            settings.attendance_sync_lookback_days,
        )
    else:
        logger.info("Automatic biometric attendance sync disabled (missing token or flag)")
        return

    # انتظار قصير بعد إقلاع السيرفر ثم تشغيل أول مزامنة تلقائية فوراً
    await asyncio.sleep(5)
    while True:
        try:
            await _run_attendance_sync_with_lock()
        except Exception:
            logger.exception("Automatic attendance sync cycle failed")
        await asyncio.sleep(interval_min * 60)


@contextlib.asynccontextmanager
async def scheduler_lifespan(app):
    maint_task = asyncio.create_task(_maintenance_loop())
    sync_task = asyncio.create_task(_attendance_sync_loop())
    try:
        yield
    finally:
        for t in (maint_task, sync_task):
            t.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await asyncio.gather(maint_task, sync_task, return_exceptions=True)
