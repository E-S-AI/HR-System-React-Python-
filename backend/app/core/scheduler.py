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
INTERVAL_SECONDS = 600  # كل 10 دقائق
_SCHEDULER_LOCK_KEY = 8421901  # قفل موحّد بين كل الـ workers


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


async def _run_cycle_with_lock(cycle: int) -> None:
    async with SessionLocal() as lock_db:
        acquired = await lock_db.scalar(
            text("SELECT pg_try_advisory_lock(:k)"), {"k": _SCHEDULER_LOCK_KEY}
        )
        if not acquired:
            return  # worker آخر ينفذ الدورة حالياً

        try:
            await run_maintenance_once()
            if (
                settings.attendance_sync_enabled
                and settings.attendance_api_token
                and cycle % 6 == 0
            ):
                async with SessionLocal() as db:
                    res = await sync_from_platform_api(db)
                    logger.info("Attendance API sync done: %s", res)
        finally:
            await lock_db.execute(
                text("SELECT pg_advisory_unlock(:k)"), {"k": _SCHEDULER_LOCK_KEY}
            )


async def _scheduler_loop() -> None:
    cycle = 0
    while True:
        try:
            await _run_cycle_with_lock(cycle)
        except Exception:
            logger.exception("Background maintenance cycle failed")
        cycle += 1
        await asyncio.sleep(INTERVAL_SECONDS)


@contextlib.asynccontextmanager
async def scheduler_lifespan(app):
    task = asyncio.create_task(_scheduler_loop())
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task