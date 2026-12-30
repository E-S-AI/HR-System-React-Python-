from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any

from app.core.config import settings

logger = logging.getLogger(__name__)

_redis_client = None
_redis_checked = False
_mem_lock = asyncio.Lock()
_mem_cache: dict[str, tuple[str, float]] = {}  # key -> (json_str, expires_at)
_MAX_MEM_KEYS = 5_000


async def _get_redis():
    global _redis_client, _redis_checked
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
        return _redis_client
    except Exception as exc:
        logger.info("Redis cache unavailable (%s); using in-memory TTL cache.", exc)
        return None


async def cache_get_json(key: str) -> Any | None:
    full_key = f"hrms:cache:{key}"
    r = await _get_redis()
    if r is not None:
        try:
            raw = await r.get(full_key)
            return json.loads(raw) if raw is not None else None
        except Exception:
            pass

    async with _mem_lock:
        entry = _mem_cache.get(full_key)
        if not entry:
            return None
        raw, exp = entry
        if exp <= time.time():
            _mem_cache.pop(full_key, None)
            return None
        return json.loads(raw)


async def cache_set_json(key: str, value: Any, ttl_seconds: int = 300) -> None:
    full_key = f"hrms:cache:{key}"
    raw = json.dumps(value, ensure_ascii=False, default=str)
    r = await _get_redis()
    if r is not None:
        try:
            await r.setex(full_key, ttl_seconds, raw)
            return
        except Exception:
            pass

    async with _mem_lock:
        now = time.time()
        if len(_mem_cache) > _MAX_MEM_KEYS:
            for k in [k for k, (_, exp) in _mem_cache.items() if exp <= now]:
                _mem_cache.pop(k, None)
        _mem_cache[full_key] = (raw, now + ttl_seconds)


async def cache_delete_prefix(prefix: str) -> None:
    """إبطال فوري لكل المفاتيح التي تبدأ ببادئة معيّنة (عند التعديل أو الحذف)."""
    full_prefix = f"hrms:cache:{prefix}"
    r = await _get_redis()
    if r is not None:
        try:
            keys = [k async for k in r.scan_iter(match=f"{full_prefix}*")]
            if keys:
                await r.delete(*keys)
            return
        except Exception:
            pass

    async with _mem_lock:
        for k in [k for k in _mem_cache if k.startswith(full_prefix)]:
            _mem_cache.pop(k, None)