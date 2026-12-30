"""
طبقة التحصين الأمني لطلبات HTTP:
- ترويسات الأمان (Security Headers) + عزل الملفات المرفوعة بـ CSP sandbox.
- حماية ضد هجمات الحجم الضخم (Oversized Payload DoS -> 413).
- تحديد معدل الطلبات (Rate Limiting) لمسارات الدخول والـ API العام.
"""
from __future__ import annotations

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.core.config import settings
from app.core.security_store import check_rate_limit

_STRICT_AUTH_PATHS = {
    "/auth/login",
    "/auth/2fa/confirm",
    "/auth/2fa/setup",
}

_FILE_RESPONSE_HINTS = (
    "/paper",
    "/file",
    "/leave-forms/",
    "/attachment",
)


def get_client_ip(request: Request) -> str:
    if settings.trust_proxy_headers:
        xri = request.headers.get("x-real-ip")
        if xri and xri.strip():
            return xri.strip()
        xff = request.headers.get("x-forwarded-for")
        if xff:
            last_ip = xff.split(",")[-1].strip()
            if last_ip:
                return last_ip
    return request.client.host if request.client else "unknown"


class SecurityHardeningMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        path = request.url.path
        method = request.method.upper()

        # 1) فحص حد حجم الطلب قبل قراءته في الذاكرة (منع OOM DoS)
        max_bytes = (settings.max_upload_mb + 2) * 1024 * 1024
        content_len = request.headers.get("content-length")
        if content_len:
            try:
                if int(content_len) > max_bytes:
                    return self._apply_headers(
                        request,
                        JSONResponse(
                            {
                                "detail": f"حجم الملف أو الطلب يتجاوز الحد الأقصى المسموح ({settings.max_upload_mb} ميغابايت)."
                            },
                            status_code=413,
                            headers={"Connection": "close"},
                        ),
                    )
            except ValueError:
                return self._apply_headers(
                    request,
                    JSONResponse({"detail": "ترويسة حجم الطلب غير صالحة."}, status_code=400 , headers={"Connection": "close"},),
                )

        # 2) Rate Limiting (يُستثنى منه OPTIONS و /health)
        if settings.rate_limit_enabled and method != "OPTIONS" and path != "/health":
            client_ip = get_client_ip(request)

            if method == "POST" and path in _STRICT_AUTH_PATHS:
                allowed, _, retry_after = await check_rate_limit(
                    f"auth:{path}:{client_ip}",
                    limit=settings.rate_limit_login_per_min,
                    window_seconds=60,
                )
                if not allowed:
                    resp = JSONResponse(
                        {
                            "detail": "تم إرسال عدد كبير من محاولات الدخول، يرجى الانتظار دقيقة ثم المحاولة مجدداً."
                        },
                        status_code=429,
                        headers={"Retry-After": str(retry_after)},
                    )
                    return self._apply_headers(request, resp)
            else:
                allowed, _, retry_after = await check_rate_limit(
                    f"api:{client_ip}",
                    limit=settings.rate_limit_api_per_min,
                    window_seconds=60,
                )
                if not allowed:
                    resp = JSONResponse(
                        {
                            "detail": "تم تجاوز الحد المسموح من الطلبات، يرجى الانتظار قليلاً ثم المحاولة."
                        },
                        status_code=429,
                        headers={"Retry-After": str(retry_after)},
                    )
                    return self._apply_headers(request, resp)

        response = await call_next(request)
        return self._apply_headers(request, response)

    @staticmethod
    def _apply_headers(request: Request, response: Response) -> Response:
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        response.headers.setdefault("X-XSS-Protection", "0")

        # منع تخزين استجابات الـ API الحساسة في ذاكرة المتصفح أو البروكسي
        if "cache-control" not in response.headers:
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"

        # عزل أي ملفات مرفوعة (PDF/صور) داخل sandbox لمنع تنفيذ أي سكربت مضمّن
        path = request.url.path
        if any(hint in path for hint in _FILE_RESPONSE_HINTS):
            response.headers["Content-Security-Policy"] = (
                "default-src 'none'; sandbox"
            )
        else:
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'none'; frame-ancestors 'none'",
            )

        # HSTS في الإنتاج أو عند استخدام HTTPS
        proto = request.headers.get("x-forwarded-proto", request.url.scheme)
        if settings.is_production or proto == "https":
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains",
            )

        return response
