from dataclasses import dataclass, field

from sqlalchemy import false, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.text import norm_search
from app.models import Employee, Governorate, OrgUnit, User, UserScope

UNRESTRICTED_ROLES = {"CENTRAL_ADMIN", "CENTRAL_HR"}


@dataclass
class Scope:
    governorates: set[str]
    org_unit_ids: set[int]  # الوحدات المسموحة لفلترة الموظفين (موسّعة بالفروع)
    visible_org_unit_ids: set[int] = field(default_factory=set)  # الوحدات الظاهرة في شجرة الهيكل

    def allows(self, governorate_code: str | None, org_unit_id: int | None) -> bool:
        if governorate_code and governorate_code in self.governorates:
            return True
        if org_unit_id is not None and org_unit_id in self.org_unit_ids:
            return True
        return False

    def allows_org_unit(self, org_unit_id: int | None) -> bool:
        if org_unit_id is None:
            return True
        return org_unit_id in self.visible_org_unit_ids

    def employee_filter(self):
        clauses = []
        if self.governorates:
            clauses.append(Employee.governorate_code.in_(list(self.governorates)))
        if self.org_unit_ids:
            clauses.append(Employee.org_unit_id.in_(list(self.org_unit_ids)))
        if not clauses:
            return false()
        return clauses[0] if len(clauses) == 1 else or_(*clauses)

    def org_unit_filter(self):
        if not self.visible_org_unit_ids:
            return false()
        return OrgUnit.id.in_(list(self.visible_org_unit_ids))


def is_unrestricted(user: User) -> bool:
    return user.is_super_admin or bool({r.code for r in user.roles} & UNRESTRICTED_ROLES)


async def descendant_ids(db: AsyncSession, roots: set[int]) -> set[int]:
    if not roots:
        return set()
    child = aliased(OrgUnit)
    tree = (
        select(OrgUnit.id)
        .where(OrgUnit.id.in_(list(roots)))
        .cte("tree", recursive=True)
    )
    tree = tree.union_all(select(child.id).where(child.parent_id == tree.c.id))
    rows = await db.scalars(select(tree.c.id))
    return set(rows.all())


def _match_gov_from_unit_name(
    unit_name: str | None,
    gov_patterns: list[tuple[str, str]],
) -> str | None:
    """يطابق اسم المديرية الفرعية مع رمز المحافظة بدقة (مع تقديم 'ريف دمشق' على 'دمشق')."""
    n_unit = norm_search(unit_name or "")
    if not n_unit:
        return None
    for norm_gov_name, gov_code in gov_patterns:
        if f"محافظه {norm_gov_name}" in n_unit:
            # منع تطابق 'ريف دمشق' مع 'دمشق'
            if norm_gov_name == "دمشق" and "ريف دمشق" in n_unit:
                continue
            return gov_code
    return None


async def get_scope(db: AsyncSession, user: User) -> Scope | None:
    """None = صلاحية شاملة بلا قيود. وإلا نطاق الفرعية (محافظات + وحدات تنظيمية)."""
    if is_unrestricted(user):
        return None

    rows = (
        await db.scalars(select(UserScope).where(UserScope.user_id == user.id))
    ).all()
    if not rows:
        return Scope(governorates=set(), org_unit_ids=set(), visible_org_unit_ids=set())

    governorates = {r.governorate_code for r in rows if r.governorate_code}
    exact = {r.org_unit_id for r in rows if r.org_unit_id and not r.include_sub_units}
    roots = {r.org_unit_id for r in rows if r.org_unit_id and r.include_sub_units}

    # تجهيز قائمة المحافظات مرتبة من الأطول للأقصر (ريف دمشق قبل دمشق)
    all_govs = (await db.scalars(select(Governorate))).all()
    gov_patterns = sorted(
        [
            (norm_search(g.governorate_name_ar), g.governorate_code)
            for g in all_govs
            if g.governorate_name_ar
        ],
        key=lambda x: len(x[0]),
        reverse=True,
    )

    # 1) إذا اختيرت مديرية فرعية (level <= 2 مع الفروع)، نستنتج محافظتها تلقائياً
    #    حتى يظهر جميع موظفي الفرعية حتى لو لم يُربط org_unit_id لديهم بعد
    if roots:
        root_units = (
            await db.scalars(select(OrgUnit).where(OrgUnit.id.in_(list(roots))))
        ).all()
        for u in root_units:
            if u.level_number <= 2:
                if u.governorate_code:
                    governorates.add(u.governorate_code)
                else:
                    inferred = _match_gov_from_unit_name(u.name_ar, gov_patterns)
                    if inferred:
                        governorates.add(inferred)

    unit_ids = set(exact)
    if roots:
        unit_ids |= await descendant_ids(db, roots)

    # 2) إذا حُددت محافظة، نجمع وحدات الهيكل التنظيمي التابعة لهذه الفرعية وفروعها
    visible_roots = set(roots)
    visible_exact = set(exact)
    if governorates:
        all_units = (await db.scalars(select(OrgUnit))).all()
        for u in all_units:
            if u.governorate_code and u.governorate_code in governorates:
                visible_roots.add(u.id)
                continue
            inferred = _match_gov_from_unit_name(u.name_ar, gov_patterns)
            if inferred and inferred in governorates:
                visible_roots.add(u.id)

    visible_org_unit_ids = set(visible_exact)
    if visible_roots:
        visible_org_unit_ids |= await descendant_ids(db, visible_roots)

    # دمج الوحدات الظاهرة ضمن org_unit_ids لضمان اتساق الفلترة
    unit_ids |= visible_org_unit_ids

    return Scope(
        governorates=governorates,
        org_unit_ids=unit_ids,
        visible_org_unit_ids=visible_org_unit_ids,
    )