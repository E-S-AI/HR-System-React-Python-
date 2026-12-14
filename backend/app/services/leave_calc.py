from datetime import date
from decimal import Decimal

from app.models import ServiceLeaveTier


def months_between(start: date, ref: date) -> int:
    months = (ref.year - start.year) * 12 + ref.month - start.month
    if ref.day < start.day:
        months -= 1
    return max(months, 0)


def completed_years(start: date, ref: date) -> int:
    return months_between(start, ref) // 12


def service_years_decimal(start: date, ref: date) -> Decimal:
    return (Decimal(months_between(start, ref)) / 12).quantize(Decimal("0.1"))


def pick_tier(tiers: list[ServiceLeaveTier], years: int) -> ServiceLeaveTier | None:
    for t in tiers:
        if years >= t.min_service_years and (
            t.max_service_years is None or years < t.max_service_years
        ):
            return t
    return None


def entitlement_days(
    start: date, year: int, base_days: int
) -> Decimal:
    """استحقاق الأيام لسنة Y مع المبدأ النسبي للسنة الأولى.

    إذا بدأ العمل بالدولة في نفس سنة المنح، يُحتسب التناسب بالأشهر المتبقية
    حتى ديسمبر من سنة Y: 1 يونيو يعطي 6/12 من الاستحقاق السنوي = 7.5 يوم من 15.
    """
    if start.year != year:
        return Decimal(base_days)
    months = 12 - start.month  # يونيو(6) -> 6، يناير(1) -> 11
    if months <= 0:
        months = 1  # ديسمبر: يُحتسب شهر واحد على الأقل
    return (Decimal(base_days) * Decimal(months) / Decimal(12)).quantize(Decimal("0.01"))