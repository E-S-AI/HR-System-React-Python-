from __future__ import annotations

import asyncio
import difflib
import re
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from sqlalchemy import insert, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.text import normalize_employment_status, normalize_gender
from app.models import (
    AppointmentCategory,
    Employee,
    EmployeeQualification,
    EmployeeTraining,
    Governorate,
    OrgUnit,
    User,
)
from app.models.org import OrgUnitJobTitle
from app.services.excel_utils import (
    RefError,
    norm_text,
    read_table,
    to_date,
    to_int,
    to_national_id,
    to_phone,
    to_text,
    workbook_bytes,
)
from app.services.scope import get_scope

MAX_ROWS = 20_000
INSERT_BATCH = 500
_IMPORT_LOCK_KEY = 7429103  # قفل معاملة PostgreSQL لمنع تصادم الاستيراد المتزامن

_AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_INVISIBLE_CHARS = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff\u0640]+")
_ELEVEN_DIGITS = re.compile(r"^\d{11}$")
_SIXTEEN_DIGITS = re.compile(r"^\d{16}$")
_EMP_CODE_RE = re.compile(r"^([A-Za-z]{2,10})\s*[-–—]\s*([A-Za-z]{1,4})\s*[-–—]\s*(\d{1,8})$")

# رموز محافظات قديمة ظهرت في الأكواد الجاهزة قبل توحيد المصفوفة
_LEGACY_CODE_GOV_MAP = {
    "AH": "HK",  # الحسكة
    "AS": "SW",  # السويداء
}
_ZERO_PLACEHOLDERS = {"0", "0.0", "00:00:00", "0000-00-00", "1900-01-00"}
_GENERIC_CAT_GROUPS = {
    "حكومه النظام السابق": {"مثبت": "Cc", "متعاقد": "C"},
    "حكومه الانقاذ": {"مثبت": "Aa", "متعاقد": "A"},
}


def _clean_spaces(val: str | None) -> str | None:
    if val is None:
        return None
    s = _INVISIBLE_CHARS.sub("", str(val))
    s = " ".join(s.strip().split())
    return s if s else None


def _norm_ar(val: str | None) -> str:
    """تطبيع عربي موحّد لمطابقة الهياكل والمسميات والأسماء وتجاوز اختلاف الهمزات والتاء والمسافة بعد كلمة محافظة."""
    s = _clean_spaces(val) or ""
    s = s.translate(_AR_DIGITS)
    s = re.sub(r"[إأآا]", "ا", s)
    s = s.replace("ى", "ي").replace("ة", "ه")
    s = re.sub(r"محافظه([^\s])", r"محافظه \1", s)
    return s.lower()


# الحقل -> (النوع، [العناوين المقبولة في Excel، الأول هو عنوان القالب])
COLUMNS: dict[str, tuple[str, list[str]]] = {
    "employee_code": ("employee_code", ["كود الموظف", "الكود الوظيفي", "الرمز الوظيفي"]),
    "self_registry_number": ("int", ["الرقم الذاتي في سجلات العاملين", "الرقم الذاتي"]),
    "biometric_code": ("text", ["رقم الموظف في البصمة", "رقم البصمة", "رقم الموظف في منصة البصمة"]),
    "is_biometric_exempt": ("bool", ["معفى من البصمة", "إعفاء من البصمة"]),
    "biometric_exempt_reason": ("text", ["سبب الإعفاء من البصمة", "سبب الإعفاء"]),
    "first_name": ("text", ["الاسم"]),
    "father_name": ("text", ["اسم الأب"]),
    "last_name": ("text", ["النسبة"]),
    "full_name_spaced": ("text", ["الاسم الثلاثي"]),
    "mother_full_name": ("text", ["اسم الأم الكامل", "اسم الأم"]),
    "national_id": ("national_id", ["الرقم الوطني"]),
    "gender": ("gender", ["الجنس"]),
    "birth_date": ("date", ["تاريخ التولد", "تاريخ الميلاد"]),
    "birth_place": ("text", ["محل الولادة"]),
    "country": ("text", ["الدولة"]),
    "civil_reg_governorate": ("text", ["المحافظة"]),
    "civil_reg_secretariat": ("text", ["الأمانة"]),
    "civil_reg_place": ("text", ["مكان القيد"]),
    "civil_reg_number": ("text", ["رقم القيد"]),
    "marital_status": ("text", ["الوضع العائلي"]),
    "wives_count": ("int", ["عدد الزوجات"]),
    "children_count": ("int", ["عدد الأبناء"]),
    "children_details": ("text", ["الأبناء"]),
    "residence_governorate": ("text", ["السكن الحالي (المحافظة)"]),
    "residence_city_region": ("text", ["السكن الحالي (المنطقة المدينة)"]),
    "residence_address_detail": ("text", ["تفصيل مكان السكن"]),
    "work_governorate": ("governorate", ["محافظة العمل"]),
    "appointment_category": ("category", ["رمز نوع التعيين/التعاقد", "رمز فئة التعيين", "فئة التعيين"]),
    "org_level_1": ("org_level", ["المستوى التنظيمي الأول"]),
    "org_level_2": ("org_level", ["المستوى التنظيمي الثاني"]),
    "org_level_3": ("org_level", ["المستوى التنظيمي الثالث"]),
    "org_level_4": ("org_level", ["المستوى التنظيمي الرابع"]),
    "org_level_5": ("org_level", ["المستوى التنظيمي الخامس"]),
    "job_title_name": ("text", ["مسمى العمل", "المسمى الوظيفي"]),
    "central_agency_job_title": ("text", ["المسمى الوظيفي حسب الجهاز المركزي"]),
    "job_classification": ("text", ["التصنيف"]),
    "current_job_category": ("text", ["الفئة الوظيفية الحالية"]),
    "job_rank": ("text", ["المرتبة"]),
    "job_grade": ("text", ["الدرجة"]),
    "permanent_or_contract": ("emp_type", ["مثبت او متعاقد"]),
    "employment_pattern": ("text", ["نمط التعيين أو التعاقد"]),
    "employment_status": ("emp_status", ["الحالة", "الوضع الوظيفي"]),
    "status_details": ("text", ["تفصيل الحالة"]),
    "merger_details": ("text", ["تفاصيل الدمج"]),
    "hiring_qualification": ("qual_hiring", ["آخر مؤهل علمي معيّن على أساسه"]),
    "qualifications_excel_raw": ("text", ["المؤهلات العلمية"]),
    "trainings_raw": ("training_list", ["الدورات التدريبية"]),
    "state_start_date": ("date", ["تاريخ بدء العمل بالدولة"]),
    "hire_date": ("date", ["تاريخ التعيين"]),
    "work_start_date": ("date", ["تاريخ المباشرة"]),
    "ministry_start_date": ("date", ["تاريخ بدء العمل بوزارة التنمية الإدارية"]),
    "termination_date": ("date", ["تاريخ الاستقالة/انهاء العقد", "تاريخ الاستقالة"]),
    "assignment_start_date": ("date", ["تاريخ بدء التكليف"]),
    "assignment_end_date": ("date", ["تاريخ انتهاء التكليف"]),
    "assignment_duration": ("text", ["مدة التكليف"]),
    "assignment_renewal_count": ("int", ["مرات تجديد التكليف", "عدد مرات تجديد التكليف"]),
    "phone_number": ("phone", ["رقم الهاتف"]),
    "electronic_account": ("text", ["حساب الكتروني"]),
    "sham_cash_account": ("sham_cash", ["حساب شام كاش", "رقم حساب شام كاش"]),
    "addition_request_info": ("text", ["طلب الإضافة"]),
    "central_notes": ("text", ["ملاحظات مركزية"]),
}

LABEL = {f: aliases[0] for f, (_, aliases) in COLUMNS.items()}
ALIAS_INDEX = {norm_text(a): f for f, (_, aliases) in COLUMNS.items() for a in aliases}
IGNORED_HEADERS = {norm_text("العمر")}
FULL_NAME_KEY = norm_text("الاسم الثلاثي")
TEXT_FORMAT_FIELDS = (
    "employee_code",
    "national_id",
    "phone_number",
    "biometric_code",
    "civil_reg_number",
    "sham_cash_account",
)
NON_EMPLOYEE_KINDS = (
    "employee_code",
    "org_level",
    "governorate",
    "category",
    "qual_hiring",
    "training_list",
)

INSERT_FIELDS = [
    f for f, (kind, _) in COLUMNS.items() if kind not in NON_EMPLOYEE_KINDS
] + ["governorate_code", "appointment_category_code", "org_levels_import_raw", "org_unit_id"]

UPDATABLE_FIELDS = [
    f for f in INSERT_FIELDS if f not in ("org_levels_import_raw", "org_unit_id", "full_name_spaced")
]

INSTRUCTIONS = [
    "تعليمات تعبئة قالب استيراد واستكمال بيانات الموظفين",
    "1) يدعم هذا القالب إضافة موظفين جدد + استكمال وتحديث بيانات موظفين مسجلين مسبقاً في نفس الملف بأمان.",
    "2) لاستكمال أو تحديث موظف موجود: يكفي إدخال معرّفه (كود الموظف أو الرقم الوطني أو رقم البصمة) مع الحقول المراد استكمالها فقط؛ الخلايا الفارغة لا تمسح البيانات القديمة.",
    "3) للموظفين الجدد: الأعمدة الإلزامية هي الاسم والنسبة (أو الاسم الثلاثي)، محافظة العمل، رقم الهاتف، تاريخ بدء العمل بالدولة، ومثبت/متعاقد (أو فئة التعيين).",
    "4) عمود «كود الموظف» اختياري للجدد: اتركه فارغاً ليولّده النظام تلقائياً، أو اكتب الكود الجاهز (مثل DM-Aa-0015).",
    "5) محافظة العمل والوضع الوظيفي والجنس والفئة: اختر القيم المعتمدة مباشرة من القوائم المنسدلة.",
    "6) رمز فئة التعيين اختياري: Aa أو A أو B أو Bb أو Cc أو C (متاح من القائمة المنسدلة).",
    "7) التواريخ بصيغة يوم/شهر/سنة (مثل 01/03/2015) أو تاريخ Excel عادي.",
    "8) الرقم الوطني: 11 رقماً بالضبط، وحساب شام كاش: 16 رقماً بالضبط (العمود منسق كنص).",
    "9) المستويات التنظيمية ومسمى العمل: اختر بالتسلسل من القوائم المنسدلة المترابطة (الأول ← الثاني ← الثالث ← الرابع ← الخامس ← مسمى العمل)، أو راجع ورقة «دليل الهيكل والمسميات».",
    "10) عمود «معفى من البصمة» اختياري: اختر (نعم) أو (لا) أو اتركه فارغاً.",
    "11) كل تحديث على موظف موجود يُسجّل تلقائياً في سجل التغييرات مع القيمة القديمة والجديدة.",
]

_TEMPLATE_ROWS = 2000

_STATIC_DROPDOWNS: dict[str, list[str]] = {
    "is_biometric_exempt": ["لا", "نعم"],
    "gender": ["ذكر", "أنثى"],
    "marital_status": ["أعزب", "متزوج", "أخرى"],
    "current_job_category": [
        "الفئة الأولى",
        "الفئة الثانية",
        "الفئة الثالثة",
        "الفئة الرابعة",
        "الفئة الخامسة",
    ],
    "permanent_or_contract": ["مثبت", "متعاقد"],
    "employment_status": [
        "قائم على رأس عمله",
        "إنهاء عقد",
        "استقالة",
        "بحكم المستقيل",
        "نقل",
        "نقل خارج ملاك",
        "ندب",
        "ندب من",
        "انتهاء ندب",
        "كف يد",
        "تسريح تأديبي",
        "إعارة",
        "تحت الصرف",
        "طرد",
        "تقاعد",
        "صرف من الخدمة",
        "إجازة بأجر",
        "تسريح طبي",
        "إيفاد",
        "وفاة",
        "تكليف",
        "نقص معلومات",
    ],
}


def _build_org_guide_rows(
    org_units: list[OrgUnit],
    job_titles: list[OrgUnitJobTitle] | None = None,
) -> list[list[str]]:
    by_id = {u.id: u for u in org_units}
    titles_by_unit: dict[int, list[str]] = {}
    if job_titles:
        for jt in job_titles:
            if jt.is_active:
                titles_by_unit.setdefault(jt.org_unit_id, []).append(jt.title_ar)

    children_count: dict[int, int] = {}
    for u in org_units:
        if u.is_active and u.parent_id is not None:
            children_count[u.parent_id] = children_count.get(u.parent_id, 0) + 1

    rows: list[list[str]] = []
    for u in org_units:
        if not u.is_active:
            continue
        chain: list[str] = []
        visited: set[int] = set()
        cur: OrgUnit | None = u
        while cur is not None and cur.id not in visited:
            visited.add(cur.id)
            chain.insert(0, cur.name_ar)
            cur = by_id.get(cur.parent_id) if cur.parent_id else None
        padded = (chain + ["", "", "", "", ""])[:5]
        unit_titles = titles_by_unit.get(u.id, [])
        gov_label = u.governorate_code or "مركزي"

        if unit_titles:
            for t in unit_titles:
                rows.append([*padded, t, u.code, gov_label])
        elif children_count.get(u.id, 0) == 0:
            rows.append([*padded, "", u.code, gov_label])

    rows.sort(key=lambda r: (r[0], r[1], r[2], r[3], r[4], r[5]))
    return rows


def _add_list_validation(
    ws,
    col_letter: str,
    formula: str,
    *,
    error_style: str = "stop",
    error_title: str = "قيمة غير معتمدة",
    error_msg: str = "يرجى اختيار قيمة صحيحة من القائمة المنسدلة.",
) -> None:
    dv = DataValidation(
        type="list",
        formula1=formula,
        allow_blank=True,
        errorStyle=error_style,
        errorTitle=error_title,
        error=error_msg,
        showErrorMessage=True,
    )
    ws.add_data_validation(dv)
    dv.add(f"{col_letter}2:{col_letter}{_TEMPLATE_ROWS + 1}")


def _attach_template_dropdowns(
    wb: Workbook,
    ws,
    col_letters: dict[str, str],
    org_units: list[OrgUnit] | None,
    job_titles: list[OrgUnitJobTitle] | None,
    governorates: list[str] | None,
    category_codes: list[str] | None,
) -> None:
    """يبني ورقة مخفية (_L) بالقوائم المنسدلة الثابتة والمترابطة للهياكل والمسميات."""
    lk = wb.create_sheet("_L")
    lk.sheet_state = "hidden"
    next_col = 1

    def write_single(header: str, values: list[str]) -> tuple[str, int] | None:
        nonlocal next_col
        clean_vals = [v for v in dict.fromkeys(values) if v]
        if not clean_vals:
            return None
        c_idx = next_col
        next_col += 1
        lk.cell(row=1, column=c_idx, value=header)
        for r_i, v in enumerate(clean_vals, start=2):
            lk.cell(row=r_i, column=c_idx, value=v)
        return get_column_letter(c_idx), len(clean_vals) + 1

    def write_pairs(
        header_k: str, header_v: str, pairs: set[tuple[str, str]]
    ) -> tuple[str, str, int] | None:
        nonlocal next_col
        if not pairs:
            return None
        sorted_pairs = sorted(pairs, key=lambda x: (x[0], x[1]))
        k_idx, v_idx = next_col, next_col + 1
        next_col += 2
        lk.cell(row=1, column=k_idx, value=header_k)
        lk.cell(row=1, column=v_idx, value=header_v)
        for r_i, (k, v) in enumerate(sorted_pairs, start=2):
            lk.cell(row=r_i, column=k_idx, value=k)
            lk.cell(row=r_i, column=v_idx, value=v)
        return get_column_letter(k_idx), get_column_letter(v_idx), len(sorted_pairs) + 1

    # 1) القوائم المنسدلة الثابتة
    for field_name, options in _STATIC_DROPDOWNS.items():
        if field_name not in col_letters:
            continue
        res = write_single(field_name, options)
        if res:
            c_let, end_r = res
            _add_list_validation(
                ws, col_letters[field_name], f"=_L!${c_let}$2:${c_let}${end_r}"
            )

    if governorates:
        res = write_single("governorates", governorates)
        if res:
            c_let, end_r = res
            rng = f"=_L!${c_let}$2:${c_let}${end_r}"
            for gov_field in (
                "work_governorate",
                "civil_reg_governorate",
                "residence_governorate",
            ):
                if gov_field in col_letters:
                    _add_list_validation(
                        ws,
                        col_letters[gov_field],
                        rng,
                        error_style="stop" if gov_field == "work_governorate" else "warning",
                    )

    if category_codes and "appointment_category" in col_letters:
        res = write_single("categories", category_codes)
        if res:
            c_let, end_r = res
            _add_list_validation(
                ws,
                col_letters["appointment_category"],
                f"=_L!${c_let}$2:${c_let}${end_r}",
            )

    # 2) القوائم المنسدلة المترابطة للمستويات التنظيمية (1 -> 2 -> 3 -> 4 -> 5) ومسمى العمل
    if not org_units:
        return

    by_id = {u.id: u for u in org_units if u.is_active}

    def unit_chain(u: OrgUnit) -> list[str]:
        chain: list[str] = []
        visited: set[int] = set()
        cur: OrgUnit | None = u
        while cur is not None and cur.id not in visited:
            visited.add(cur.id)
            chain.insert(0, cur.name_ar)
            cur = by_id.get(cur.parent_id) if cur.parent_id else None
        return chain

    l1_set: set[str] = set()
    l2_pairs: set[tuple[str, str]] = set()
    l3_pairs: set[tuple[str, str]] = set()
    l4_pairs: set[tuple[str, str]] = set()
    l5_pairs: set[tuple[str, str]] = set()
    title_pairs: set[tuple[str, str]] = set()

    for u in by_id.values():
        ch = unit_chain(u)
        if len(ch) >= 1:
            l1_set.add(ch[0])
        if len(ch) >= 2:
            l2_pairs.add((ch[0], ch[1]))
        if len(ch) >= 3:
            l3_pairs.add((f"{ch[0]}|{ch[1]}", ch[2]))
        if len(ch) >= 4:
            l4_pairs.add((f"{ch[0]}|{ch[1]}|{ch[2]}", ch[3]))
        if len(ch) >= 5:
            l5_pairs.add((f"{ch[0]}|{ch[1]}|{ch[2]}|{ch[3]}", ch[4]))

    if job_titles:
        for jt in job_titles:
            if not jt.is_active or jt.org_unit_id not in by_id:
                continue
            ch = unit_chain(by_id[jt.org_unit_id])
            padded = (ch + ["", "", "", "", ""])[:5]
            title_pairs.add(("|".join(padded), jt.title_ar))

    c1 = col_letters.get("org_level_1")
    c2 = col_letters.get("org_level_2")
    c3 = col_letters.get("org_level_3")
    c4 = col_letters.get("org_level_4")
    c5 = col_letters.get("org_level_5")
    ct = col_letters.get("job_title_name")

    if c1 and l1_set:
        res1 = write_single("L1", sorted(l1_set))
        if res1:
            col_l1, end_1 = res1
            _add_list_validation(
                ws,
                c1,
                f"=_L!${col_l1}$2:${col_l1}${end_1}",
                error_msg="يرجى اختيار المستوى التنظيمي الأول من القائمة.",
            )

    def bind_cascade(
        target_col: str | None,
        key_expr: str,
        pairs: set[tuple[str, str]],
        tag: str,
        style: str = "warning",
    ) -> None:
        if not target_col or not pairs:
            return
        res = write_pairs(f"K_{tag}", f"V_{tag}", pairs)
        if not res:
            return
        k_col, v_col, end_r = res
        formula = (
            f"=OFFSET(_L!${v_col}$2,"
            f"MATCH({key_expr},_L!${k_col}$2:${k_col}${end_r},0)-1,0,"
            f"COUNTIF(_L!${k_col}$2:${k_col}${end_r},{key_expr}),1)"
        )
        _add_list_validation(
            ws,
            target_col,
            formula,
            error_style=style,
            error_msg="القيمة غير مطابقة للهيكل التنظيمي المختار؛ يرجى الاختيار من القائمة المنسدلة.",
        )

    if c1 and c2:
        bind_cascade(c2, f"${c1}2", l2_pairs, "L2", style="stop")
    if c1 and c2 and c3:
        bind_cascade(c3, f'${c1}2&"|"&${c2}2', l3_pairs, "L3", style="stop")
    if c1 and c2 and c3 and c4:
        bind_cascade(c4, f'${c1}2&"|"&${c2}2&"|"&${c3}2', l4_pairs, "L4", style="stop")
    if c1 and c2 and c3 and c4 and c5:
        bind_cascade(c5, f'${c1}2&"|"&${c2}2&"|"&${c3}2&"|"&${c4}2', l5_pairs, "L5", style="stop")
    if c1 and c2 and c3 and c4 and c5 and ct:
        bind_cascade(
            ct,
            f'${c1}2&"|"&${c2}2&"|"&${c3}2&"|"&${c4}2&"|"&${c5}2',
            title_pairs,
            "TITLE",
            style="warning",
        )


def build_template(
    org_units: list[OrgUnit] | None = None,
    job_titles: list[OrgUnitJobTitle] | None = None,
    governorates: list[str] | None = None,
    category_codes: list[str] | None = None,
) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "الموظفون"
    ws.sheet_view.rightToLeft = True
    ws.freeze_panes = "A2"
    header_fill = PatternFill(start_color="0B2E25", end_color="0B2E25", fill_type="solid")
    header_font = Font(bold=True, color="CEB682")

    col_letters: dict[str, str] = {}
    for col, (name, (_, aliases)) in enumerate(COLUMNS.items(), start=1):
        letter = get_column_letter(col)
        col_letters[name] = letter
        cell = ws.cell(row=1, column=col, value=aliases[0])
        cell.font = header_font
        cell.fill = header_fill
        ws.column_dimensions[letter].width = (
            24 if name.startswith("org_level_") or name == "job_title_name" else 18
        )
        if name in TEXT_FORMAT_FIELDS:
            for r in range(2, _TEMPLATE_ROWS + 2):
                ws.cell(row=r, column=col).number_format = "@"

    _attach_template_dropdowns(
        wb, ws, col_letters, org_units, job_titles, governorates, category_codes
    )

    if org_units is not None:
        guide = wb.create_sheet("دليل الهيكل والمسميات")
        guide.sheet_view.rightToLeft = True
        guide_headers = [
            "المستوى التنظيمي الأول",
            "المستوى التنظيمي الثاني",
            "المستوى التنظيمي الثالث",
            "المستوى التنظيمي الرابع",
            "المستوى التنظيمي الخامس",
            "مسمى العمل",
            "رمز الوحدة",
            "المحافظة",
        ]
        for col, title in enumerate(guide_headers, start=1):
            c = guide.cell(row=1, column=col, value=title)
            c.font = header_font
            c.fill = header_fill
            guide.column_dimensions[c.column_letter].width = 28 if col <= 6 else 16

        guide_rows = _build_org_guide_rows(org_units, job_titles)
        if not guide_rows:
            guide.cell(
                row=2,
                column=1,
                value="لا توجد وحدات تنظيمية فعّالة بعد — يرجى استيراد أو إضافة الهيكل التنظيمي أولاً.",
            )
        else:
            for r_idx, row_vals in enumerate(guide_rows, start=2):
                for c_idx, val in enumerate(row_vals, start=1):
                    guide.cell(row=r_idx, column=c_idx, value=val)

    notes = wb.create_sheet("تعليمات")
    notes.sheet_view.rightToLeft = True
    notes.column_dimensions["A"].width = 110
    for i, line in enumerate(INSTRUCTIONS, start=1):
        c = notes.cell(row=i, column=1, value=line)
        if i == 1:
            c.font = Font(bold=True, size=12)
    return workbook_bytes(wb)


async def build_template_with_org(db: AsyncSession, actor: User | None = None) -> bytes:
    scope = await get_scope(db, actor) if actor is not None else None

    units_q = select(OrgUnit).where(OrgUnit.is_active).order_by(OrgUnit.level_number, OrgUnit.id)
    titles_q = (
        select(OrgUnitJobTitle)
        .where(OrgUnitJobTitle.is_active.is_(True))
        .order_by(OrgUnitJobTitle.org_unit_id, OrgUnitJobTitle.id)
    )
    govs_q = select(Governorate.governorate_name_ar).order_by(Governorate.id)

    if scope is not None:
        units_q = units_q.where(scope.org_unit_filter())
        if scope.visible_org_unit_ids:
            titles_q = titles_q.where(
                OrgUnitJobTitle.org_unit_id.in_(list(scope.visible_org_unit_ids))
            )
        else:
            titles_q = titles_q.where(OrgUnitJobTitle.id == -1)
        if scope.governorates:
            govs_q = govs_q.where(Governorate.governorate_code.in_(list(scope.governorates)))
        else:
            govs_q = govs_q.where(Governorate.id == -1)

    units = (await db.scalars(units_q)).all()
    titles = (await db.scalars(titles_q)).all()
    govs = (await db.scalars(govs_q)).all()
    cats = (
        await db.scalars(
            select(AppointmentCategory.category_code).order_by(AppointmentCategory.id)
        )
    ).all()
    return await asyncio.to_thread(
        build_template, list(units), list(titles), list(govs), list(cats)
    )


def build_template_csv() -> bytes:
    import csv
    import io

    buf = io.StringIO(newline="")
    csv.writer(buf, lineterminator="\r\n").writerow(
        [aliases[0] for _, (_, aliases) in COLUMNS.items()]
    )
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


# ---------------------------------------------------------------- المراجع
@dataclass
class Lookups:
    governorates: dict[str, str]
    gov_codes: set[str]
    category_codes: set[str]
    category_codes_ci: dict[str, str]
    category_labels: dict[str, str]
    category_types: dict[str, str]
    org_index: dict[tuple[int | None, str], int]
    org_name_by_id: dict[int, str]
    org_children_names: dict[int | None, dict[str, str]]
    single_root_id: int | None
    unit_job_titles: dict[int, dict[str, str]]


async def load_lookups(db: AsyncSession) -> Lookups:
    govs = (await db.scalars(select(Governorate))).all()
    cats = (await db.scalars(select(AppointmentCategory))).all()
    units = (
        await db.scalars(select(OrgUnit).where(OrgUnit.is_active).order_by(OrgUnit.id))
    ).all()
    titles = (
        await db.scalars(
            select(OrgUnitJobTitle).where(OrgUnitJobTitle.is_active.is_(True))
        )
    ).all()

    gmap: dict[str, str] = {}
    gov_codes: set[str] = set()
    for g in govs:
        gov_codes.add(g.governorate_code)
        for key in (g.governorate_name_ar, g.governorate_name_en, g.governorate_code):
            gmap[norm_text(key)] = g.governorate_code
            gmap[_norm_ar(key)] = g.governorate_code

    org_index: dict[tuple[int | None, str], int] = {}
    org_name_by_id: dict[int, str] = {}
    org_children_names: dict[int | None, dict[str, str]] = {}
    roots: list[int] = []

    for u in units:
        org_name_by_id[u.id] = u.name_ar
        n_ar = _norm_ar(u.name_ar)
        org_index.setdefault((u.parent_id, n_ar), u.id)
        org_children_names.setdefault(u.parent_id, {}).setdefault(n_ar, u.name_ar)
        if u.code:
            org_index.setdefault((u.parent_id, _norm_ar(u.code)), u.id)
        if u.parent_id is None:
            roots.append(u.id)

    unit_job_titles: dict[int, dict[str, str]] = {}
    for jt in titles:
        unit_job_titles.setdefault(jt.org_unit_id, {}).setdefault(
            _norm_ar(jt.title_ar), jt.title_ar
        )

    return Lookups(
        governorates=gmap,
        gov_codes=gov_codes,
        category_codes={c.category_code for c in cats},
        category_codes_ci={c.category_code.lower(): c.category_code for c in cats},
        category_labels={_norm_ar(c.category_label_ar): c.category_code for c in cats},
        category_types={c.category_code: c.employment_type for c in cats},
        org_index=org_index,
        org_name_by_id=org_name_by_id,
        org_children_names=org_children_names,
        single_root_id=roots[0] if len(roots) == 1 else None,
        unit_job_titles=unit_job_titles,
    )


def _suggest(norm_value: str, candidates: dict[str, str]) -> str | None:
    if not candidates:
        return None
    matches = difflib.get_close_matches(norm_value, list(candidates.keys()), n=1, cutoff=0.6)
    return candidates[matches[0]] if matches else None


def resolve_org_unit(
    levels: dict[str, str], lk: Lookups
) -> tuple[int | None, dict[str, str], RowError | None]:
    if not levels:
        return None, {}, None

    cleaned_levels: dict[str, str] = {}
    parent: int | None = None
    unit_id: int | None = None
    start_idx = 0

    if not levels.get("1") and levels.get("2") and lk.single_root_id is not None:
        parent = lk.single_root_id
        unit_id = lk.single_root_id
        cleaned_levels["1"] = lk.org_name_by_id[lk.single_root_id]
        start_idx = 1

    lvl_keys = ("1", "2", "3", "4", "5")
    for idx in range(start_idx, len(lvl_keys)):
        lvl = lvl_keys[idx]
        raw_val = _clean_spaces(levels.get(lvl))
        if not raw_val or raw_val == "0":
            deeper = next(
                (
                    k
                    for k in lvl_keys[idx + 1:]
                    if (_clean_spaces(levels.get(k)) or "0") != "0"
                ),
                None,
            )
            if deeper:
                col_label = LABEL[f"org_level_{deeper}"]
                return (
                    None,
                    levels,
                    (
                        col_label,
                        _clean_spaces(levels.get(deeper)),
                        "INVALID_VALUE",
                        f"لا يمكن تعبئة {col_label} مع ترك {LABEL[f'org_level_{lvl}']} فارغاً",
                    ),
                )
            break

        norm_val = _norm_ar(raw_val)
        found = lk.org_index.get((parent, norm_val))
        if found is None:
            col_label = LABEL[f"org_level_{lvl}"]
            parent_label = lk.org_name_by_id.get(parent) if parent is not None else "المستوى الأول"
            suggestion = _suggest(norm_val, lk.org_children_names.get(parent, {}))
            msg = f"الوحدة «{raw_val}» غير موجودة تحت «{parent_label}» في الهيكل التنظيمي"
            if suggestion:
                msg += f" — هل تقصد: «{suggestion}»؟"
            return None, levels, (col_label, raw_val, "UNKNOWN_REFERENCE", msg)

        unit_id = parent = found
        cleaned_levels[lvl] = lk.org_name_by_id[found]

    return unit_id, cleaned_levels, None


def _validate_job_title(
    unit_id: int | None, job_title: str | None, lk: Lookups
) -> tuple[str | None, RowError | None]:
    if unit_id is None or not job_title:
        return job_title, None
    allowed_titles = lk.unit_job_titles.get(unit_id)
    if not allowed_titles:
        return job_title, None
    norm_job = _norm_ar(job_title)
    official_job = allowed_titles.get(norm_job)
    if official_job:
        return official_job, None
    unit_name = lk.org_name_by_id.get(unit_id, f"#{unit_id}")
    suggestion = _suggest(norm_job, allowed_titles)
    msg = f"المسمى «{job_title}» غير موجود ضمن مسميات الوحدة «{unit_name}»"
    if suggestion:
        msg += f" — هل تقصد: «{suggestion}»؟"
    return job_title, (LABEL["job_title_name"], job_title, "UNKNOWN_REFERENCE", msg)


# ---------------------------------------------------------------- مؤهلات ودورات
_SPLIT = re.compile(r"[\r\n;؛|]+")


def split_items(raw: str | None) -> list[str]:
    if not raw:
        return []
    items, seen = [], set()
    for part in _SPLIT.split(raw):
        item = part.strip(" \t-•*·")
        key = norm_text(item)
        if item and key not in seen:
            seen.add(key)
            items.append(item)
    return items


def _qual_row(text_value: str, is_hiring: bool) -> dict:
    return {
        "qualification_level": text_value[:100],
        "notes": text_value if len(text_value) > 100 else None,
        "is_hiring_qualification": is_hiring,
    }


def build_qualifications(raw: str | None, hiring: str | None) -> list[dict]:
    hiring_key = norm_text(hiring) if hiring else None
    rows, hiring_done = [], False
    for item in split_items(raw):
        is_hiring = bool(hiring_key) and not hiring_done and norm_text(item) == hiring_key
        hiring_done = hiring_done or is_hiring
        rows.append(_qual_row(item, is_hiring))
    if hiring and not hiring_done:
        rows.append(_qual_row(hiring.strip(), True))
    return rows


# ---------------------------------------------------------------- تحليل الصفوف
RowError = tuple[str | None, str | None, str, str]  # (العمود، القيمة، النوع، الرسالة)


@dataclass
class RowResult:
    row_no: int
    data: dict
    bad_fields: set[str] = field(default_factory=set)
    errors: list[RowError] = field(default_factory=list)


def _raw(v) -> str | None:
    return None if v is None else str(v)[:200]


def _parse_employee_code(raw, lk: Lookups) -> tuple[str, str, str, int] | None:
    t = _clean_spaces(to_text(raw))
    if t is None:
        return None
    t_ascii = t.translate(_AR_DIGITS)
    if t_ascii in _ZERO_PLACEHOLDERS:
        return None
    m = _EMP_CODE_RE.match(t_ascii)
    if not m:
        raise ValueError("صيغة كود الموظف غير صحيحة (المطلوب مثل: DM-Aa-0001)")
    gov_raw, cat_raw, serial_raw = m.group(1).upper(), m.group(2), m.group(3)
    if gov_raw not in lk.gov_codes and gov_raw not in _LEGACY_CODE_GOV_MAP:
        raise RefError(f"رمز المحافظة في كود الموظف غير معروف: {gov_raw}")
    canonical_cat = lk.category_codes_ci.get(cat_raw.lower())
    if canonical_cat is None:
        raise RefError(f"رمز الفئة في كود الموظف غير معروف: {cat_raw}")
    serial = int(serial_raw)
    if serial < 1:
        raise ValueError("الرقم التسلسلي في كود الموظف يجب أن يكون أكبر من الصفر")
    canonical_code = f"{gov_raw}-{canonical_cat}-{serial:04d}"
    return canonical_code, gov_raw, canonical_cat, serial


def _convert(kind: str, raw, lk: Lookups):
    if kind in ("text", "qual_hiring", "training_list"):
        return _clean_spaces(to_text(raw))
    if kind == "org_level":
        t = _clean_spaces(to_text(raw))
        return None if (t is None or t == "0") else t
    if kind == "bool":
        t = _clean_spaces(to_text(raw))
        if t is None:
            return None
        n = _norm_ar(t)
        if n in ("نعم", "معفي", "معفا", "yes", "true", "1", "y"):
            return True
        if n in ("لا", "غير معفي", "no", "false", "0", "n"):
            return False
        raise ValueError("القيمة يجب أن تكون: نعم أو لا")
    if kind == "employee_code":
        return _parse_employee_code(raw, lk)
    if kind == "int":
        return to_int(raw)
    if kind == "date":
        t = _clean_spaces(to_text(raw))
        if t is not None and t.translate(_AR_DIGITS) in _ZERO_PLACEHOLDERS:
            return None
        return to_date(raw)
    if kind == "phone":
        return to_phone(raw)
    if kind == "national_id":
        val = to_national_id(raw)
        if val is None or val in _ZERO_PLACEHOLDERS:
            return None
        if not _ELEVEN_DIGITS.match(val):
            raise ValueError("الرقم الوطني يجب أن يتكون من 11 رقماً بالضبط")
        return val
    if kind == "sham_cash":
        t = to_text(raw)
        if t is None:
            return None
        cleaned = re.sub(r"[\s\-]+", "", t.translate(_AR_DIGITS))
        if cleaned.endswith(".0") and cleaned[:-2].isdigit():
            cleaned = cleaned[:-2]
        if cleaned in _ZERO_PLACEHOLDERS:
            return None
        if not _SIXTEEN_DIGITS.match(cleaned):
            raise ValueError("رقم حساب شام كاش يجب أن يتكون من 16 رقماً بالضبط")
        return cleaned
    if kind == "gender":
        t = _clean_spaces(to_text(raw))
        if t is None:
            return None
        g = normalize_gender(t)
        if g is None:
            raise ValueError("الجنس يجب أن يكون ذكر أو أنثى")
        return g
    if kind == "governorate":
        t = _clean_spaces(to_text(raw))
        if t is None:
            return None
        code = lk.governorates.get(norm_text(t)) or lk.governorates.get(_norm_ar(t))
        if code is None:
            raise RefError(f"محافظة غير معروفة: {t}")
        return code
    if kind == "category":
        t = _clean_spaces(to_text(raw))
        if t is None:
            return None
        if t in lk.category_codes:
            return t
        ci = lk.category_codes_ci.get(t.lower())
        if ci:
            return ci
        n = _norm_ar(t)
        if n in _GENERIC_CAT_GROUPS:
            return ("__GROUP__", n)
        code = lk.category_labels.get(n)
        if code is None:
            raise RefError(f"رمز فئة التعيين غير معروف: {t}")
        return code
    if kind == "emp_type":
        t = _clean_spaces(to_text(raw))
        if t is None:
            return None
        n = _norm_ar(t)
        if n.startswith("مثبت"):
            return "مثبت"
        if n.startswith("متعاقد") or n.startswith("عقد") or "ساعات" in n:
            return "متعاقد"
        raise ValueError("القيمة يجب أن تكون: مثبت أو متعاقد")
    if kind == "emp_status":
        t = _clean_spaces(to_text(raw))
        if t is None:
            return None
        return normalize_employment_status(t)
    raise ValueError(f"نوع عمود غير معروف: {kind}")


def build_mapping(headers: list):
    mapping: dict[int, str] = {}
    unmapped: list[str] = []
    seen: set[str] = set()
    for i, h in enumerate(headers):
        if h is None:
            continue
        key = norm_text(h)
        if key in IGNORED_HEADERS:
            continue
        if "_" in str(h) and key == FULL_NAME_KEY:
            continue
        f = ALIAS_INDEX.get(key)
        if f is None or f in seen:
            unmapped.append(str(h))
            continue
        seen.add(f)
        mapping[i] = f

    present = set(mapping.values())
    has_name = {"first_name", "last_name"} <= present or "full_name_spaced" in present
    has_identifier = bool(
        present & {"employee_code", "national_id", "biometric_code"}
        or ("phone_number" in present and has_name)
    )
    missing: list[str] = []
    if not has_identifier:
        missing.append(
            "عمود معرّف واحد على الأقل (كود الموظف أو الرقم الوطني أو رقم البصمة أو الاسم والهاتف)"
        )
    return mapping, unmapped, missing


def _normalize_row_fields(d: dict, levels: dict, lk: Lookups, errs: list, bad: set) -> None:
    preset_code = d.get("_preset_code")
    cat_group = d.pop("_cat_group", None)

    if preset_code:
        code_gov = d["_preset_gov"]
        code_cat = d["_preset_cat"]

        # نستنتج محافظة العمل من الكود فقط إذا كانت فارغة، ولا نرفض اختلافها للمنقولين
        if not d.get("governorate_code") and "work_governorate" not in bad:
            mapped_gov = _LEGACY_CODE_GOV_MAP.get(code_gov, code_gov)
            if mapped_gov in lk.gov_codes:
                d["governorate_code"] = mapped_gov

        # الفئة من الكود هي المرجع المعتمد، خصوصاً عند كتابة «حكومة النظام السابق» أو «حكومة الإنقاذ»
        if not d.get("appointment_category_code") and "appointment_category" not in bad:
            d["appointment_category_code"] = code_cat
        elif d.get("appointment_category_code") and d["appointment_category_code"] != code_cat:
            # في حال اختلاف وصف الفئة عن رمز الكود الجاهز، نعتمد رمز الكود المولّد مسبقاً
            d["appointment_category_code"] = code_cat

    # إذا لم يوجد كود جاهز لكن كُتب «حكومة النظام السابق / الإنقاذ»، نستنتج الفئة من مثبت/متعاقد
    if not d.get("appointment_category_code") and cat_group in _GENERIC_CAT_GROUPS:
        ptype = d.get("permanent_or_contract")
        if ptype in _GENERIC_CAT_GROUPS[cat_group]:
            d["appointment_category_code"] = _GENERIC_CAT_GROUPS[cat_group][ptype]

    first, father, last = d.get("first_name"), d.get("father_name"), d.get("last_name")
    full = d.get("full_name_spaced")
    if full and not (first and last):
        parts = full.split()
        if len(parts) == 3:
            first, father, last = first or parts[0], father or parts[1], last or parts[2]
        else:
            errs.append((
                "الاسم الثلاثي",
                full,
                "INVALID_VALUE",
                "تعذّر تقسيم الاسم الثلاثي لأنه ليس من 3 كلمات، املأ الاسم والنسبة",
            ))
    if first:
        d["first_name"] = first
    if father:
        d["father_name"] = father
    if last:
        d["last_name"] = last
    if first and last:
        d["full_name_spaced"] = " ".join(p for p in (first, father, last) if p)

    unit_id, cleaned_levels, org_err = resolve_org_unit(levels, lk)
    if org_err:
        errs.append(org_err)
    d["org_levels_import_raw"] = cleaned_levels
    d["org_unit_id"] = unit_id

    if unit_id is not None and d.get("job_title_name"):
        official_job, job_err = _validate_job_title(unit_id, d["job_title_name"], lk)
        if job_err:
            errs.append(job_err)
        elif official_job:
            d["job_title_name"] = official_job


def parse_rows(rows, headers, mapping, lk: Lookups) -> list[RowResult]:
    results: list[RowResult] = []
    for row_no, cells in rows:
        d: dict = {}
        errs: list[RowError] = []
        bad: set[str] = set()
        levels: dict[str, str] = {}
        for idx, f in mapping.items():
            raw = cells[idx] if idx < len(cells) else None
            kind = COLUMNS[f][0]
            label = str(headers[idx])
            try:
                val = _convert(kind, raw, lk)
            except RefError as exc:
                errs.append((label, _raw(raw), "UNKNOWN_REFERENCE", str(exc)))
                bad.add(f)
                continue
            except ValueError as exc:
                errs.append((label, _raw(raw), "INVALID_VALUE", str(exc)))
                bad.add(f)
                continue
            if val is None:
                continue
            if kind == "employee_code":
                canonical_code, code_gov, code_cat, code_serial = val
                d["_preset_code"] = canonical_code
                d["_preset_gov"] = code_gov
                d["_preset_cat"] = code_cat
                d["_preset_serial"] = code_serial
            elif kind == "org_level":
                levels[f[-1]] = val
            elif kind == "governorate":
                d["governorate_code"] = val
            elif kind == "category":
                if isinstance(val, tuple) and val[0] == "__GROUP__":
                    d["_cat_group"] = val[1]
                else:
                    d["appointment_category_code"] = val
            else:
                d[f] = val
        _normalize_row_fields(d, levels, lk, errs, bad)
        results.append(RowResult(row_no, d, bad, errs))
    return results


# ---------------------------------------------------------------- التحليل الكامل (جديد + تحديث)
@dataclass
class Analysis:
    mapping_info: dict
    file_failed: bool = False
    total_rows: int = 0
    valid: list[tuple[int, dict]] = field(default_factory=list)
    errors: list[tuple[int, str | None, str | None, str, str]] = field(default_factory=list)
    error_rows: int = 0
    duplicate_rows: int = 0


async def _fetch_employees_by(db: AsyncSession, column, values: set) -> list[Employee]:
    if not values:
        return []
    found: list[Employee] = []
    vals = list(values)
    for i in range(0, len(vals), 1000):
        batch = (await db.scalars(select(Employee).where(column.in_(vals[i:i + 1000])))).all()
        found.extend(batch)
    return found


def _validate_new_employee_required(
    d: dict, bad: set[str], lk: Lookups, errs: list[RowError]
) -> None:
    def require(src_field: str, key: str) -> None:
        if not d.get(key) and src_field not in bad:
            errs.append((
                LABEL[src_field],
                None,
                "REQUIRED_MISSING",
                f"{LABEL[src_field]} مطلوب للموظف الجديد",
            ))

    require("work_governorate", "governorate_code")
    require("phone_number", "phone_number")
    require("state_start_date", "state_start_date")

    if not (d.get("first_name") and d.get("last_name")) and "full_name_spaced" not in bad:
        errs.append((
            "الاسم / النسبة",
            None,
            "REQUIRED_MISSING",
            "الاسم والنسبة مطلوبان للموظف الجديد (أو اسم ثلاثي من 3 كلمات)",
        ))

    cat = d.get("appointment_category_code")
    cat_type = lk.category_types.get(cat) if cat else None
    ptype = d.get("permanent_or_contract")
    if ptype and cat_type and ptype != cat_type:
        errs.append((
            LABEL["permanent_or_contract"],
            ptype,
            "INVALID_VALUE",
            f"تعارض: الفئة {cat} تعني {cat_type} بينما الخلية تقول {ptype}",
        ))
    elif not ptype:
        if cat_type:
            d["permanent_or_contract"] = cat_type
        elif "permanent_or_contract" not in bad and "appointment_category" not in bad:
            errs.append((
                LABEL["permanent_or_contract"],
                None,
                "REQUIRED_MISSING",
                "حدد مثبت/متعاقد أو رمز فئة تعيين للموظف الجديد",
            ))


async def analyze(
    db: AsyncSession, path: Path, sheet_name: str | None, header_row: int, actor: User
) -> Analysis:
    try:
        headers, rows = await asyncio.to_thread(
            read_table, path, sheet_name, header_row, MAX_ROWS
        )
    except ValueError as exc:
        return Analysis({"file_error": str(exc)}, file_failed=True)
    except Exception:
        return Analysis(
            {"file_error": "تعذّرت قراءة الملف، تأكد أنه بصيغة xlsx وغير تالف"},
            file_failed=True,
        )

    mapping, unmapped, missing = build_mapping(headers)
    info = {
        "mapped": {str(headers[i]): f for i, f in mapping.items()},
        "unmapped": unmapped,
        "missing_required": missing,
        "header_row": header_row,
    }
    if missing:
        return Analysis(info, file_failed=True, total_rows=len(rows))

    lk = await load_lookups(db)
    parsed = await asyncio.to_thread(parse_rows, rows, headers, mapping, lk)
    scope = await get_scope(db, actor)

    nat_vals = {p.data["national_id"] for p in parsed if p.data.get("national_id")}
    bio_vals = {p.data["biometric_code"] for p in parsed if p.data.get("biometric_code")}
    code_vals = {p.data["_preset_code"] for p in parsed if p.data.get("_preset_code")}
    serial_vals = {
        p.data["_preset_serial"] for p in parsed if p.data.get("_preset_serial") is not None
    }
    phone_vals = {p.data["phone_number"] for p in parsed if p.data.get("phone_number")}

    by_code: dict[str, Employee] = {}
    by_nat: dict[str, Employee] = {}
    by_bio: dict[str, Employee] = {}
    by_serial: dict[int, Employee] = {}
    by_phone: dict[str, list[Employee]] = {}

    seen_emp_objs: dict[int, Employee] = {}
    for emp in (
        await _fetch_employees_by(db, Employee.employee_code, code_vals)
        + await _fetch_employees_by(db, Employee.national_id, nat_vals)
        + await _fetch_employees_by(db, Employee.biometric_code, bio_vals)
        + await _fetch_employees_by(db, Employee.global_serial_number, serial_vals)
        + await _fetch_employees_by(db, Employee.phone_number, phone_vals)
    ):
        seen_emp_objs[emp.id] = emp

    for emp in seen_emp_objs.values():
        if emp.employee_code:
            by_code[emp.employee_code] = emp
        if emp.national_id:
            by_nat[emp.national_id] = emp
        if emp.biometric_code:
            by_bio[emp.biometric_code] = emp
        by_serial[emp.global_serial_number] = emp
        if emp.phone_number:
            by_phone.setdefault(emp.phone_number, []).append(emp)

    seen_in_file: dict[str, dict] = {
        "national_id": {},
        "biometric_code": {},
        "_preset_code": {},
        "_preset_serial": {},
        "_target_emp": {},
    }
    labels = {
        "national_id": "الرقم الوطني",
        "biometric_code": "رقم البصمة",
        "_preset_code": "كود الموظف",
        "_preset_serial": "الرقم التسلسلي في الكود",
    }

    out = Analysis(info, total_rows=len(rows))
    new_count = 0
    update_count = 0

    for p in parsed:
        errs = list(p.errors)
        d = p.data
        is_dup = False

        matched: dict[int, Employee] = {}
        if d.get("_preset_code") and d["_preset_code"] in by_code:
            e = by_code[d["_preset_code"]]
            matched[e.id] = e
        if d.get("national_id") and d["national_id"] in by_nat:
            e = by_nat[d["national_id"]]
            matched[e.id] = e
        if d.get("biometric_code") and d["biometric_code"] in by_bio:
            e = by_bio[d["biometric_code"]]
            matched[e.id] = e

        target_emp: Employee | None = None
        if len(matched) > 1:
            names = " / ".join(e.full_name_spaced for e in matched.values())
            errs.append((
                "معرّفات الموظف",
                d.get("_preset_code") or d.get("national_id") or d.get("biometric_code"),
                "INVALID_VALUE",
                f"تضارب خطير: الصف يجمع معرّفات تخص أكثر من موظف في النظام ({names})",
            ))
        elif len(matched) == 1:
            target_emp = next(iter(matched.values()))
        else:
            phone = d.get("phone_number")
            if phone and d.get("first_name") and d.get("last_name") and phone in by_phone:
                fn_norm = _norm_ar(d["first_name"])
                ln_norm = _norm_ar(d["last_name"])
                phone_matches = [
                    e
                    for e in by_phone[phone]
                    if _norm_ar(e.first_name) == fn_norm and _norm_ar(e.last_name) == ln_norm
                ]
                if len(phone_matches) == 1:
                    target_emp = phone_matches[0]

        if target_emp is not None:
            d["_action"] = "update"
            d["_target_employee_id"] = target_emp.id

            if target_emp.id in seen_in_file["_target_emp"]:
                errs.append((
                    "كود الموظف",
                    target_emp.employee_code or target_emp.full_name_spaced,
                    "DUPLICATE_IN_FILE",
                    f"الموظف مكرر أكثر من مرة في نفس الملف (أول ظهور في الصف {seen_in_file['_target_emp'][target_emp.id]})",
                ))
                is_dup = True
            else:
                seen_in_file["_target_emp"][target_emp.id] = p.row_no

            if scope is not None:
                if not scope.allows(target_emp.governorate_code, target_emp.org_unit_id):
                    errs.append((
                        "محافظة العمل",
                        target_emp.governorate_code,
                        "OUT_OF_SCOPE",
                        "الموظف خارج نطاق صلاحيتك",
                    ))
                new_gov = d.get("governorate_code") or target_emp.governorate_code
                new_org = (
                    d.get("org_unit_id")
                    if d.get("org_unit_id") is not None
                    else target_emp.org_unit_id
                )
                if not scope.allows(new_gov, new_org):
                    errs.append((
                        "محافظة العمل",
                        new_gov,
                        "OUT_OF_SCOPE",
                        "الموقع الجديد خارج نطاق صلاحيتك",
                    ))

            if target_emp.employee_code:
                if d.get("_preset_code") and d["_preset_code"] != target_emp.employee_code:
                    errs.append((
                        LABEL["employee_code"],
                        d["_preset_code"],
                        "INVALID_VALUE",
                        f"لا يمكن تغيير الكود المعتمد ({target_emp.employee_code}) عبر الاستيراد",
                    ))
                if (
                    d.get("appointment_category_code")
                    and target_emp.appointment_category_code
                    and d["appointment_category_code"] != target_emp.appointment_category_code
                ):
                    errs.append((
                        LABEL["appointment_category"],
                        d["appointment_category_code"],
                        "INVALID_VALUE",
                        f"لا يمكن تغيير فئة التعيين لموظف لديه كود معتمد ({target_emp.employee_code})",
                    ))
            elif (
                d.get("_preset_serial") is not None
                and d["_preset_serial"] != target_emp.global_serial_number
            ):
                errs.append((
                    LABEL["employee_code"],
                    d.get("_preset_code"),
                    "INVALID_VALUE",
                    f"الموظف مسجل مسبقاً برقم تسلسلي ({target_emp.formatted_serial}) يختلف عن الكود المدخل",
                ))

            eff_cat = d.get("appointment_category_code") or target_emp.appointment_category_code
            eff_cat_type = lk.category_types.get(eff_cat) if eff_cat else None
            eff_ptype = d.get("permanent_or_contract") or target_emp.permanent_or_contract
            if (
                d.get("permanent_or_contract")
                and eff_cat_type
                and d["permanent_or_contract"] != eff_cat_type
            ):
                errs.append((
                    LABEL["permanent_or_contract"],
                    d["permanent_or_contract"],
                    "INVALID_VALUE",
                    f"تعارض: الفئة {eff_cat} تعني {eff_cat_type} بينما الخلية تقول {d['permanent_or_contract']}",
                ))
            elif (
                d.get("appointment_category_code")
                and eff_cat_type
                and not d.get("permanent_or_contract")
            ):
                if eff_ptype != eff_cat_type:
                    d["permanent_or_contract"] = eff_cat_type

            if d.get("org_unit_id") is None and d.get("job_title_name") and target_emp.org_unit_id:
                official_job, job_err = _validate_job_title(
                    target_emp.org_unit_id, d["job_title_name"], lk
                )
                if job_err:
                    errs.append(job_err)
                elif official_job:
                    d["job_title_name"] = official_job

            for key, owner_map in (
                ("national_id", by_nat),
                ("biometric_code", by_bio),
                ("_preset_code", by_code),
                ("_preset_serial", by_serial),
            ):
                v = d.get(key)
                if v is None or v == "":
                    continue
                disp = f"{v:04d}" if key == "_preset_serial" else str(v)
                owner = owner_map.get(v)
                if owner is not None and owner.id != target_emp.id:
                    errs.append((
                        labels[key],
                        disp,
                        "DUPLICATE_IN_DB",
                        f"{labels[key]} مسجل لموظف آخر ({owner.full_name_spaced})",
                    ))
                    is_dup = True
                elif v in seen_in_file[key]:
                    errs.append((
                        labels[key],
                        disp,
                        "DUPLICATE_IN_FILE",
                        f"{labels[key]} مكرر في الملف (أول ظهور في الصف {seen_in_file[key][v]})",
                    ))
                    is_dup = True
                else:
                    seen_in_file[key][v] = p.row_no

        else:
            d["_action"] = "insert"
            _validate_new_employee_required(d, p.bad_fields, lk, errs)

            gov = d.get("governorate_code")
            if scope is not None and gov and not scope.allows(gov, d.get("org_unit_id")):
                errs.append(("محافظة العمل", gov, "OUT_OF_SCOPE", "الموظف خارج نطاق صلاحيتك"))

            for key, owner_map in (
                ("national_id", by_nat),
                ("biometric_code", by_bio),
                ("_preset_code", by_code),
                ("_preset_serial", by_serial),
            ):
                v = d.get(key)
                if v is None or v == "":
                    continue
                disp = f"{v:04d}" if key == "_preset_serial" else str(v)
                if v in owner_map:
                    errs.append((
                        labels[key],
                        disp,
                        "DUPLICATE_IN_DB",
                        f"{labels[key]} مسجل مسبقاً في النظام",
                    ))
                    is_dup = True
                elif v in seen_in_file[key]:
                    errs.append((
                        labels[key],
                        disp,
                        "DUPLICATE_IN_FILE",
                        f"{labels[key]} مكرر في الملف (أول ظهور في الصف {seen_in_file[key][v]})",
                    ))
                    is_dup = True
                else:
                    seen_in_file[key][v] = p.row_no

        if errs:
            out.error_rows += 1
            out.duplicate_rows += 1 if is_dup else 0
            out.errors.extend((p.row_no, c, raw, t, m) for (c, raw, t, m) in errs)
        else:
            out.valid.append((p.row_no, d))
            if d["_action"] == "update":
                update_count += 1
            else:
                new_count += 1

    info["new_rows"] = new_count
    info["update_rows"] = update_count
    info["org_unlinked_rows"] = sum(
        1
        for p in parsed
        if p.data.get("org_levels_import_raw") and not p.data.get("org_unit_id")
    )
    return out


async def _write_change_logs(db: AsyncSession, logs: list[dict]) -> None:
    if not logs:
        return
    ChangeLogModel = None
    try:
        from app.models import EmployeeChangeLog as ChangeLogModel  # type: ignore
    except ImportError:
        try:
            from app.models.employee import EmployeeChangeLog as ChangeLogModel  # type: ignore
        except ImportError:
            ChangeLogModel = None

    if ChangeLogModel is None:
        return
    valid_cols = set(ChangeLogModel.__table__.columns.keys())
    payload = [{k: v for k, v in row.items() if k in valid_cols} for row in logs]
    for i in range(0, len(payload), INSERT_BATCH):
        await db.execute(insert(ChangeLogModel), payload[i:i + INSERT_BATCH])


async def insert_valid(db: AsyncSession, valid: list[tuple[int, dict]], actor_id: int) -> None:
    if not valid:
        return

    await db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": _IMPORT_LOCK_KEY})

    to_insert = [(row_no, d) for row_no, d in valid if d.get("_action") != "update"]
    to_update = [(row_no, d) for row_no, d in valid if d.get("_action") == "update"]

    if to_insert:
        preset_serials = [
            d["_preset_serial"] for _, d in to_insert if d.get("_preset_serial") is not None
        ]
        need_auto_count = len(to_insert) - len(preset_serials)

        if preset_serials:
            max_preset = max(preset_serials)
            seq_row = (
                await db.execute(
                    text("SELECT last_value, is_called FROM employee_global_serial_seq")
                )
            ).one()
            current_max = seq_row[0] if seq_row[1] else 0
            if max_preset > current_max:
                await db.execute(
                    text("SELECT setval('employee_global_serial_seq', :val, true)"),
                    {"val": max_preset},
                )

        auto_serials: list[int] = []
        if need_auto_count > 0:
            auto_serials = list(
                (
                    await db.scalars(
                        text(
                            "select nextval('employee_global_serial_seq') from generate_series(1, :n)"
                        ),
                        {"n": need_auto_count},
                    )
                ).all()
            )
        auto_iter = iter(auto_serials)

        records = []
        assigned_serials: list[int] = []
        for _, d in to_insert:
            preset_serial = d.get("_preset_serial")
            if preset_serial is not None:
                serial = preset_serial
                formatted = f"{serial:04d}"
                emp_code = d["_preset_code"]
            else:
                serial = next(auto_iter)
                formatted = f"{serial:04d}"
                cat = d.get("appointment_category_code")
                emp_code = f"{d['governorate_code']}-{cat}-{formatted}" if cat else None

            assigned_serials.append(serial)
            rec = {f: d.get(f) for f in INSERT_FIELDS}
            rec.update(
                global_serial_number=serial,
                formatted_serial=formatted,
                employee_code=emp_code,
                updated_by_hr_id=actor_id,
                org_levels_import_raw=d.get("org_levels_import_raw") or {},
            )
            for f in ("wives_count", "children_count", "assignment_renewal_count"):
                rec[f] = rec[f] or 0
            rec["is_biometric_exempt"] = bool(rec.get("is_biometric_exempt"))
            records.append(rec)

        id_by_serial: dict[int, int] = {}
        for i in range(0, len(records), INSERT_BATCH):
            result = await db.execute(
                insert(Employee).returning(Employee.id, Employee.global_serial_number),
                records[i:i + INSERT_BATCH],
            )
            for emp_id, serial in result.all():
                id_by_serial[serial] = emp_id

        quals: list[dict] = []
        trainings: list[dict] = []
        for (_, d), serial in zip(to_insert, assigned_serials):
            emp_id = id_by_serial[serial]
            for q in build_qualifications(
                d.get("qualifications_excel_raw"), d.get("hiring_qualification")
            ):
                quals.append({"employee_id": emp_id, "created_by_user_id": actor_id, **q})
            for t in split_items(d.get("trainings_raw")):
                trainings.append(
                    {
                        "employee_id": emp_id,
                        "course_name": t[:200],
                        "notes": t if len(t) > 200 else None,
                        "created_by_user_id": actor_id,
                    }
                )
        for i in range(0, len(quals), INSERT_BATCH):
            await db.execute(insert(EmployeeQualification), quals[i:i + INSERT_BATCH])
        for i in range(0, len(trainings), INSERT_BATCH):
            await db.execute(insert(EmployeeTraining), trainings[i:i + INSERT_BATCH])

    if to_update:
        target_ids = [d["_target_employee_id"] for _, d in to_update]
        emp_by_id: dict[int, Employee] = {}
        for i in range(0, len(target_ids), INSERT_BATCH):
            chunk = target_ids[i:i + INSERT_BATCH]
            locked = (
                await db.scalars(
                    select(Employee).where(Employee.id.in_(chunk)).with_for_update()
                )
            ).all()
            for e in locked:
                emp_by_id[e.id] = e

        existing_quals: dict[int, set[str]] = {}
        existing_trainings: dict[int, set[str]] = {}
        for i in range(0, len(target_ids), INSERT_BATCH):
            chunk = target_ids[i:i + INSERT_BATCH]
            for q_emp_id, q_lvl in (
                await db.execute(
                    select(
                        EmployeeQualification.employee_id,
                        EmployeeQualification.qualification_level,
                    ).where(EmployeeQualification.employee_id.in_(chunk))
                )
            ).all():
                existing_quals.setdefault(q_emp_id, set()).add(norm_text(q_lvl))
            for t_emp_id, t_name in (
                await db.execute(
                    select(EmployeeTraining.employee_id, EmployeeTraining.course_name).where(
                        EmployeeTraining.employee_id.in_(chunk)
                    )
                )
            ).all():
                existing_trainings.setdefault(t_emp_id, set()).add(norm_text(t_name))

        change_logs: list[dict] = []
        new_quals: list[dict] = []
        new_trainings: list[dict] = []
        recalc_emps: list[Employee] = []

        for _, d in to_update:
            emp = emp_by_id.get(d["_target_employee_id"])
            if emp is None:
                continue

            changed_any = False
            name_changed = False
            start_date_changed = False

            for f in UPDATABLE_FIELDS:
                if f not in d or d[f] is None:
                    continue
                new_val = d[f]
                old_val = getattr(emp, f)
                if new_val != old_val:
                    setattr(emp, f, new_val)
                    changed_any = True
                    if f in ("first_name", "father_name", "last_name"):
                        name_changed = True
                    if f == "state_start_date":
                        start_date_changed = True
                    change_logs.append(
                        {
                            "employee_id": emp.id,
                            "field_name": f,
                            "old_value": None if old_val is None else str(old_val)[:500],
                            "new_value": str(new_val)[:500],
                            "change_reason": "استكمال/تحديث عبر استيراد Excel",
                            "changed_by_user_id": actor_id,
                        }
                    )

            if d.get("org_unit_id") is not None and d["org_unit_id"] != emp.org_unit_id:
                old_unit = emp.org_unit_id
                emp.org_unit_id = d["org_unit_id"]
                emp.org_levels_import_raw = d.get("org_levels_import_raw") or {}
                changed_any = True
                change_logs.append(
                    {
                        "employee_id": emp.id,
                        "field_name": "org_unit_id",
                        "old_value": None if old_unit is None else str(old_unit),
                        "new_value": str(emp.org_unit_id),
                        "change_reason": "استكمال/تحديث عبر استيراد Excel",
                        "changed_by_user_id": actor_id,
                    }
                )

            if name_changed:
                emp.full_name_spaced = " ".join(
                    p for p in (emp.first_name, emp.father_name, emp.last_name) if p
                )

            if not emp.employee_code and emp.governorate_code and emp.appointment_category_code:
                emp.employee_code = (
                    f"{emp.governorate_code}-{emp.appointment_category_code}-{emp.formatted_serial}"
                )
                changed_any = True
                change_logs.append(
                    {
                        "employee_id": emp.id,
                        "field_name": "employee_code",
                        "old_value": None,
                        "new_value": emp.employee_code,
                        "change_reason": "توليد تلقائي بعد استكمال فئة التعيين عبر Excel",
                        "changed_by_user_id": actor_id,
                    }
                )

            if changed_any:
                emp.updated_by_hr_id = actor_id
            if start_date_changed:
                recalc_emps.append(emp)

            seen_q = existing_quals.setdefault(emp.id, set())
            for q in build_qualifications(
                d.get("qualifications_excel_raw"), d.get("hiring_qualification")
            ):
                k = norm_text(q["qualification_level"])
                if k not in seen_q:
                    seen_q.add(k)
                    new_quals.append({"employee_id": emp.id, "created_by_user_id": actor_id, **q})

            seen_t = existing_trainings.setdefault(emp.id, set())
            for t in split_items(d.get("trainings_raw")):
                k = norm_text(t[:200])
                if k not in seen_t:
                    seen_t.add(k)
                    new_trainings.append(
                        {
                            "employee_id": emp.id,
                            "course_name": t[:200],
                            "notes": t if len(t) > 200 else None,
                            "created_by_user_id": actor_id,
                        }
                    )

        for i in range(0, len(new_quals), INSERT_BATCH):
            await db.execute(insert(EmployeeQualification), new_quals[i:i + INSERT_BATCH])
        for i in range(0, len(new_trainings), INSERT_BATCH):
            await db.execute(insert(EmployeeTraining), new_trainings[i:i + INSERT_BATCH])
        await _write_change_logs(db, change_logs)

        if recalc_emps:
            from app.services.leave_balances import recalc_balances_from_year

            current_year = date.today().year
            for emp in recalc_emps:
                await recalc_balances_from_year(db, emp, actor_id, current_year)