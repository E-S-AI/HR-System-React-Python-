"""
مخزن أمني موحّد يعتمد على Redis في الإنتاج مع تراجع تلقائي آمن إلى الذاكرة المحلية
في بيئة التطوير (إذا لم تكن مكتبة redis مثبّتة أو كان خادم Redis متوقفاً).

يدعم:
1. تحديد معدل الطلبات (Rate Limiting) بنظام النافذة المنزلقة.
2. القائمة السوداء لإبطال توكنات JWT عند تسجيل الخروج.
3. إبطال جميع توكنات مستخدم معيّن عند تغيير كلمة السر أو إعادة ضبط 2FA.
4. منع إعادة استخدام رمز Google Authenticator (TOTP Replay Protection).
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import time
from collections import deque

from app.core.config import settings

logger = logging.getLogger(__name__)

_redis_client = None
_redis_checked = False
_redis_warned = False

# مخازن الذاكرة الاحتياطية (تُستخدم فقط عند عدم توفر Redis)
_mem_lock = asyncio.Lock()
_mem_windows: dict[str, deque[float]] = {}
_mem_kv: dict[str, tuple[str, float]] = {}  # key -> (value, expires_at)
_MAX_MEM_KEYS = 20_000


async def _get_redis():
    global _redis_client, _redis_checked, _redis_warned
    if _redis_client is not None:
        return _redis_client
    if _redis_checked:
        return None
    _redis_checked = True
    try:
        import redis.asyncio as aioredis  # type: ignore

        client = aioredis.from_url(
            settings.redis_url,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=1.5,
            socket_timeout=1.5,
        )
        await client.ping()
        _redis_client = client
        logger.info("Security store connected to Redis successfully.")
        return _redis_client
    except Exception as exc:
        if not _redis_warned:
            _redis_warned = True
            level = logging.WARNING if settings.is_production else logging.INFO
            logger.log(
                level,
                "Redis unavailable for security store (%s); falling back to in-memory store.",
                exc,
            )
        return None


def _prune_mem_if_needed(now: float) -> None:
    if len(_mem_kv) > _MAX_MEM_KEYS:
        expired = [k for k, (_, exp) in _mem_kv.items() if exp <= now]
        for k in expired:
            _mem_kv.pop(k, None)
    if len(_mem_windows) > _MAX_MEM_KEYS:
        stale = [k for k, dq in _mem_windows.items() if not dq or dq[-1] < now - 120]
        for k in stale:
            _mem_windows.pop(k, None)


def token_fingerprint(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()[:32]


async def check_rate_limit(
    bucket: str, limit: int, window_seconds: int = 60
) -> tuple[bool, int, int]:
    """
    يرجع (allowed, remaining, retry_after_seconds).
    """
    now = time.time()
    r = await _get_redis()
    if r is not None:
        try:
            key = f"hrms:rl:{bucket}"
            pipe = r.pipeline()
            pipe.incr(key)
            pipe.ttl(key)
            count, ttl = await pipe.execute()
            if ttl is None or ttl < 0:
                await r.expire(key, window_seconds)
                ttl = window_seconds
            allowed = int(count) <= limit
            remaining = max(0, limit - int(count))
            return allowed, remaining, max(1, int(ttl))
        except Exception:
            pass  # تراجع آمن للذاكرة في حال انقطاع لحظي لـ Redis

    async with _mem_lock:
        _prune_mem_if_needed(now)
        dq = _mem_windows.setdefault(bucket, deque())
        cutoff = now - window_seconds
        while dq and dq[0] <= cutoff:
            dq.popleft()
        if len(dq) >= limit:
            retry_after = max(1, int(window_seconds - (now - dq[0])))
            return False, 0, retry_after
        dq.append(now)
        return True, max(0, limit - len(dq)), 0


async def revoke_token(token_id: str, ttl_seconds: int) -> None:
    """إبطال توكن JWT محدد حتى تاريخ انتهاء صلاحيته."""
    ttl = max(60, int(ttl_seconds))
    r = await _get_redis()
    if r is not None:
        try:
            await r.setex(f"hrms:revoked:tok:{token_id}", ttl, "1")
            return
        except Exception:
            pass
    async with _mem_lock:
        now = time.time()
        _prune_mem_if_needed(now)
        _mem_kv[f"tok:{token_id}"] = ("1", now + ttl)


async def is_token_revoked(token_id: str) -> bool:
    r = await _get_redis()
    if r is not None:
        try:
            return bool(await r.exists(f"hrms:revoked:tok:{token_id}"))
        except Exception:
            pass
    async with _mem_lock:
        entry = _mem_kv.get(f"tok:{token_id}")
        if not entry:
            return False
        _, exp = entry
        if exp <= time.time():
            _mem_kv.pop(f"tok:{token_id}", None)
            return False
        return True


async def revoke_user_tokens_before(user_id: int, ts: int | None = None) -> None:
    """إبطال كل توكنات المستخدم الصادرة قبل لحظة تغيير كلمة المرور أو إيقاف الحساب."""
    cutoff = int(ts or time.time())
    ttl = max(3600, settings.access_token_minutes * 60 + 300)
    r = await _get_redis()
    if r is not None:
        try:
            await r.setex(f"hrms:revoked:usr:{user_id}", ttl, str(cutoff))
            return
        except Exception:
            pass
    async with _mem_lock:
        now = time.time()
        _prune_mem_if_needed(now)
        _mem_kv[f"usr:{user_id}"] = (str(cutoff), now + ttl)


async def get_user_revoked_before(user_id: int) -> int | None:
    r = await _get_redis()
    if r is not None:
        try:
            val = await r.get(f"hrms:revoked:usr:{user_id}")
            return int(val) if val else None
        except Exception:
            pass
    async with _mem_lock:
        entry = _mem_kv.get(f"usr:{user_id}")
        if not entry:
            return None
        val, exp = entry
        if exp <= time.time():
            _mem_kv.pop(f"usr:{user_id}", None)
            return None
        return int(val)


async def mark_totp_used(user_id: int, code: str, ttl_seconds: int = 90) -> bool:
    """
    يسجّل استخدام رمز TOTP لمدة 90 ثانية لمنع إعادة استخدام نفس الرمز (Replay Attack).
    يرجع True إذا كان الرمز جديداً، وFalse إذا استُخدم مسبقاً.
    """
    key_suffix = f"totp:{user_id}:{code}"
    r = await _get_redis()
    if r is not None:
        try:
            created = await r.set(f"hrms:{key_suffix}", "1", ex=ttl_seconds, nx=True)
            return bool(created)
        except Exception:
            pass
    async with _mem_lock:
        now = time.time()
        _prune_mem_if_needed(now)
        existing = _mem_kv.get(key_suffix)
        if existing and existing[1] > now:
            return False
        _mem_kv[key_suffix] = ("1", now + ttl_seconds)
        return True
