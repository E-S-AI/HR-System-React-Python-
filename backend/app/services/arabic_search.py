"""
Arabic-aware search helpers for SQLAlchemy columns.
"""
import re

from sqlalchemy import and_, func, or_

from app.core.text import norm_search, to_ascii_digits

_LIKE_SPECIAL = re.compile(r"([\\_%])")


def escape_like(value: str) -> str:
    return _LIKE_SPECIAL.sub(r"\\\1", value)


def norm_sql(column):
    """
    PostgreSQL expression mirroring norm_search() in app.core.text:
    - strips zero-width/BiDi chars, Arabic diacritics, and tatweel
    - unifies alef variants -> ا , alef maqsura -> ي , ta marbuta -> ه
    - converts Arabic-Indic / Persian digits -> 0-9
    - collapses whitespace
    """
    col = func.coalesce(column, "")
    col = func.lower(col)
    # إزالة التشكيل والتطويل والأحرف الخفية
    col = func.regexp_replace(
        col,
        r"[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]",
        "",
        "g",
    )
    # توحيد الهمزات والألف المقصورة والتاء المربوطة (ة -> ه) + الأرقام العربية والفارسية
    col = func.translate(
        col,
        "أإآٱىة٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹",
        "اااايه01234567890123456789",
    )
    # استبدال الرموز غير الحرفية بمسافة وتوحيد المسافات
    col = func.regexp_replace(col, r"\s+", " ", "g")
    return func.trim(col)


def compact_sql(column):
    """نفس التطبيع العربي مع إزالة كل المسافات لمعالجة الأسماء المركبة (عبدالله / عبد الله)."""
    return func.replace(norm_sql(column), " ", "")


def name_search_conditions(search: str, column):
    """
    إرجاع شروط البحث بالاسم العربي (AND بين الكلمات)، مع دعم البحث بالاسم المركب بدون مسافات.
    """
    clean = to_ascii_digits(search or "")
    normed_query = norm_search(clean)
    words = normed_query.split()
    if not words:
        return []

    normed_col = norm_sql(column)
    word_conds = [
        normed_col.ilike(f"%{escape_like(w)}%", escape="\\")
        for w in words
    ]

    compact_query = "".join(words)
    if len(compact_query) >= 2:
        compact_cond = compact_sql(column).ilike(
            f"%{escape_like(compact_query)}%", escape="\\"
        )
        return [or_(and_(*word_conds), compact_cond)]

    return word_conds