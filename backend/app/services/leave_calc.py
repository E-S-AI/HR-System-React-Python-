from datetime import date, timedelta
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


def accrued_months_in_year(
    start: date,
    year: int,
    as_of: date,
    termination_date: date | None = None,
) -> int:
    """عدد الأشهر المكتملة المستحقة داخل السنة Y حتى تاريخ as_of (أو تاريخ إنهاء الخدمة)."""
    year_start = date(year, 1, 1)
    year_end = date(year, 12, 31)
    eff_start = max(start, year_start)
    eff_end = min(as_of, year_end)
    if termination_date is not None:
        eff_end = min(eff_end, termination_date)
    if eff_end < eff_start:
        return 0
    # إضافة يوم واحد لـ eff_end تجعل إتمام آخر يوم بالشهر (مثل 31/03 أو 31/12) يُحسب شهراً كاملاً
    return min(months_between(eff_start, eff_end + timedelta(days=1)), 12)


def entitlement_days(
    start: date,
    year: int,
    base_days: int,
    termination_date: date | None = None,
) -> Decimal:
    """الاستحقاق السنوي الأقصى لسنة Y (مع التناسب الدقيق لأشهر الخدمة خلال السنة الأولى)."""
    months = accrued_months_in_year(start, year, date(year, 12, 31), termination_date)
    if months <= 0:
        return Decimal("0.00")
    return (Decimal(base_days) * Decimal(months) / Decimal(12)).quantize(Decimal("0.01"))


def accrued_days_as_of(
    start: date,
    year: int,
    base_days: int,
    as_of: date,
    termination_date: date | None = None,
) -> Decimal:
    """الأيام المتراكمة الفعلية حتى تاريخ as_of (لا تتجاوز الاستحقاق السنوي ولا تسحب من المستقبل)."""
    months = accrued_months_in_year(start, year, as_of, termination_date)
    if months <= 0:
        return Decimal("0.00")
    return (Decimal(base_days) * Decimal(months) / Decimal(12)).quantize(Decimal("0.01"))