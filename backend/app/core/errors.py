"""
Exception handlers for FastAPI, returning clean Arabic user-facing error messages.
Never leak technical details, English framework strings, ports, or SQL/trace errors.
"""
import logging
import re

from fastapi.exceptions import HTTPException, RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.core.labels_ar import FIELD_LABELS_AR

logger = logging.getLogger(__name__)

_ARABIC_RE = re.compile(r"[\u0600-\u06FF]")

_STATUS_FALLBACK_AR = {
    400: "تعذّر تنفيذ الطلب، يرجى التحقق من البيانات المدخلة.",
    401: "يجب تسجيل الدخول للمتابعة.",
    403: "ليست لديك صلاحية لتنفيذ هذا الإجراء.",
    404: "العنصر المطلوب غير موجود.",
    405: "الإجراء المطلوب غير مسموح به.",
    409: "يوجد تعارض مع بيانات مسجلة مسبقاً.",
    413: "حجم الملف المرفق أكبر من الحد المسموح به.",
    422: "البيانات المدخلة غير صالحة، يرجى المراجعة والمحاولة مجدداً.",
    423: "الحساب مقفل مؤقتاً، يرجى المحاولة لاحقاً أو مراجعة الموارد البشرية.",
    429: "تم إرسال عدد كبير من الطلبات، يرجى الانتظار قليلاً ثم المحاولة.",
}

_FORBIDDEN_TECH_TOKENS = (
    "traceback",
    "sqlalchemy",
    "psycopg",
    "asyncpg",
    "<!doctype",
    "<html",
    "internal server error",
    "keyerror",
    "attributeerror",
    "typeerror",
    "valueerror",
    "integrityerror",
)


def _safe_arabic_detail(detail, status_code: int) -> str:
    if isinstance(detail, str):
        text = detail.strip()
        lower = text.lower()
        if (
            text
            and _ARABIC_RE.search(text)
            and not any(tok in lower for tok in _FORBIDDEN_TECH_TOKENS)
        ):
            return text
    if status_code >= 500:
        return "حدث خلل مؤقت في النظام، يرجى المحاولة مرة أخرى لاحقاً."
    return _STATUS_FALLBACK_AR.get(status_code, "تعذّر تنفيذ الطلب، يرجى المحاولة مرة أخرى.")


def http_exception_handler(request: Request, exc: HTTPException):
    """Guarantees clean Arabic user-facing messages on every HTTPException."""
    if exc.status_code >= 500:
        logger.error("HTTP %s on %s %s: %s", exc.status_code, request.method, request.url.path, exc.detail)
    return JSONResponse(
        {"detail": _safe_arabic_detail(exc.detail, exc.status_code)},
        status_code=exc.status_code,
    )


def starlette_exception_handler(request: Request, exc: StarletteHTTPException):
    """Same sanitization for Starlette-level exceptions (404/405/etc.)."""
    if exc.status_code >= 500:
        logger.error("Starlette HTTP %s on %s %s: %s", exc.status_code, request.method, request.url.path, exc.detail)
    return JSONResponse(
        {"detail": _safe_arabic_detail(exc.detail, exc.status_code)},
        status_code=exc.status_code,
    )


def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Returns 422 with clean Arabic field names and messages."""
    errors_out = []
    for err_dict in exc.errors():
        error_type = err_dict["type"]
        loc = err_dict["loc"]
        ctx = err_dict.get("ctx", {})

        field_name = None
        for item in reversed(loc):
            if isinstance(item, str):
                field_name = item
                break
        if field_name is None:
            field_name = "unknown"

        index_part = ""
        if loc and isinstance(loc[-1], int):
            index_part = f" (السطر {loc[-1] + 1})"

        label = FIELD_LABELS_AR.get(field_name, "الحقل المدخل")
        label_with_index = label + index_part
        msg = _error_message(error_type, label_with_index, err_dict.get("msg", ""), ctx)

        errors_out.append({
            "field": field_name + index_part,
            "label": label_with_index,
            "message": msg,
        })

    summary = " | ".join(e["message"] for e in errors_out) or _STATUS_FALLBACK_AR[422]
    return JSONResponse({"detail": summary, "errors": errors_out}, status_code=422)


def _error_message(error_type: str, label: str, raw_msg: str, ctx: dict) -> str:
    if error_type == "missing":
        return f"الحقل «{label}» مطلوب"
    if error_type in ("string_type", "int_type", "bool_type", "date_type", "time_type"):
        return f"نوع القيمة في الحقل «{label}» غير صحيح"
    if error_type == "string_too_long":
        max_len = ctx.get("max_length", "")
        return f"الحقل «{label}» أطول من {max_len} حرفاً"
    if error_type == "string_too_short":
        return f"الحقل «{label}» أقصر من الحد المطلوب"
    if error_type == "string_pattern_mismatch":
        return f"صيغة الحقل «{label}» غير صحيحة"
    if error_type in ("int_parsing", "float_parsing"):
        return f"الحقل «{label}» يجب أن يكون رقماً"
    if error_type in ("greater_than", "greater_than_equal", "less_than", "less_than_equal"):
        return f"قيمة الحقل «{label}» خارج المدى المسموح"
    if error_type in ("date_parsing", "date_from_datetime_parsing"):
        return f"التاريخ في الحقل «{label}» غير صالح، استخدم الصيغة سنة-شهر-يوم (مثال 2026-12-31)"
    if error_type == "time_parsing":
        return f"الوقت في الحقل «{label}» غير صالح، استخدم الصيغة ساعة:دقيقة (مثال 08:30)"
    if error_type == "datetime_parsing":
        return f"التاريخ والوقت في الحقل «{label}» غير صالحين"
    if error_type == "bool_parsing":
        return f"الحقل «{label}» يجب أن يكون نعم أو لا"
    if error_type in ("literal_error", "enum"):
        return f"قيمة غير مسموحة في الحقل «{label}»"
    if error_type == "extra_forbidden":
        return f"الحقل «{label}» غير مسموح تعديله"
    if error_type == "too_long":
        return f"عدد العناصر في «{label}» أكبر من المسموح"
    if error_type == "json_invalid":
        return "صيغة البيانات المرسلة غير صحيحة"
    if error_type == "value_error":
        cleaned = raw_msg[len("Value error, "):] if raw_msg.startswith("Value error, ") else raw_msg
        if _ARABIC_RE.search(cleaned):
            return cleaned
        return f"قيمة غير صالحة في الحقل «{label}»"
    return f"قيمة غير صالحة في الحقل «{label}»"


def unhandled_exception_handler(request: Request, exc: Exception):
    """Log the exception with full trace on server, return clean generic Arabic message."""
    logger.exception(
        "Unhandled exception: %s %s", request.method, request.url.path, exc_info=exc
    )
    return JSONResponse(
        {"detail": "حدث خلل مؤقت في النظام، يرجى المحاولة مرة أخرى لاحقاً."},
        status_code=500,
    )


def register_exception_handlers(app):
    from fastapi import HTTPException as FastAPIHTTPException

    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(FastAPIHTTPException, http_exception_handler)
    app.add_exception_handler(StarletteHTTPException, starlette_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)
