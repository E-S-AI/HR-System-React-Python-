import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Save, AlertCircle, CheckCircle2, Info, FileUp, FileText, Download } from 'lucide-react';
import { extractErrorMessage, toAsciiDigits } from '../../lib/api';
import { patchEmployee } from '../../services/employees';
import {
  uploadIdCardPdf,
  idCardPdfApiPath,
  openPdfBlob,
  downloadPdfBlob,
} from '../../services/employeeFiles';
import {
  MARITAL_STATUS_OPTIONS,
  JOB_CATEGORY_OPTIONS,
  EMPLOYMENT_STATUS_OPTIONS,
  SYRIAN_GOVERNORATES,
  withLegacyOption,
} from '../../lib/employeeOptions';
import type {
  EmployeeDetail,
  EmployeePatch,
  EmployeePatchResult,
} from '../../types/employee';
import type { Governorate, OrgUnit } from '../../types/org';
import { OrgUnitCascadeSelect } from '../OrgUnitCascadeSelect';
import { JobTitleCascadeInput } from '../JobTitleCascadeInput';

interface ProfileTabProps {
  employee: EmployeeDetail;
  governorates: Governorate[];
  orgUnits: OrgUnit[];
  onUpdated: (result: EmployeePatchResult) => void;
}

const INT_FIELDS = new Set<string>([
  'self_registry_number',
  'org_unit_id',
  'wives_count',
  'children_count',
  'assignment_renewal_count',
]);

const BOOL_FIELDS = new Set<string>(['is_biometric_exempt']);

const DIGIT_STRING_FIELDS = new Set<string>([
  'national_id',
  'phone_number',
  'biometric_code',
  'civil_reg_number',
]);

const EDITABLE_FIELDS: Array<keyof EmployeePatch> = [
  'first_name',
  'father_name',
  'last_name',
  'mother_full_name',
  'national_id',
  'gender',
  'birth_date',
  'birth_place',
  'self_registry_number',
  'biometric_code',
  'is_biometric_exempt',
  'biometric_exempt_reason',
  'country',
  'civil_reg_governorate',
  'civil_reg_secretariat',
  'civil_reg_place',
  'civil_reg_number',
  'marital_status',
  'wives_count',
  'children_count',
  'children_details',
  'residence_governorate',
  'residence_city_region',
  'residence_address_detail',
  'governorate_code',
  'org_unit_id',
  'permanent_or_contract',
  'job_title_name',
  'central_agency_job_title',
  'job_classification',
  'current_job_category',
  'job_rank',
  'job_grade',
  'employment_pattern',
  'employment_status',
  'status_details',
  'merger_details',
  'qualifications_excel_raw',
  'state_start_date',
  'hire_date',
  'work_start_date',
  'ministry_start_date',
  'termination_date',
  'assignment_start_date',
  'assignment_end_date',
  'assignment_duration',
  'assignment_renewal_count',
  'phone_number',
  'electronic_account',
  'sham_cash_account',
  'addition_request_info',
  'central_notes',
];

function toFormMap(emp: EmployeeDetail): Record<string, string> {
  const map: Record<string, string> = {};
  for (const key of EDITABLE_FIELDS) {
    const val = emp[key as keyof EmployeeDetail];
    if (BOOL_FIELDS.has(key)) {
      map[key] = val ? 'true' : 'false';
    } else {
      map[key] = val === null || val === undefined ? '' : String(val);
    }
  }
  return map;
}

export function ProfileTab({
  employee,
  governorates,
  orgUnits,
  onUpdated,
}: ProfileTabProps) {
  const [form, setForm] = useState<Record<string, string>>(() => toFormMap(employee));
  const [changeReason, setChangeReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Array<{ field: string; label?: string; message: string }>
  >([]);
  const [successInfo, setSuccessInfo] = useState<string | null>(null);
  const idCardPdfRef = useRef<HTMLInputElement>(null);
  const [idCardPdf, setIdCardPdf] = useState<File | null>(null);
  const [uploadingIdCard, setUploadingIdCard] = useState(false);

  useEffect(() => {
    setForm(toFormMap(employee));
  }, [employee]);

  const handleUploadIdCard = async () => {
    if (!idCardPdf) return;
    setErrorMsg(null);
    setSuccessInfo(null);
    setUploadingIdCard(true);
    try {
      await uploadIdCardPdf(employee.id, idCardPdf);
      setIdCardPdf(null);
      if (idCardPdfRef.current) idCardPdfRef.current.value = '';
      setSuccessInfo('تم رفع صورة الهوية (PDF) بنجاح.');
      onUpdated({
        employee: { ...employee, has_id_card_pdf: true },
        changed_fields: [],
        balances_recalculated: 0,
        account_deactivated: false,
      });
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setUploadingIdCard(false);
    }
  };

  const handlePreviewIdCard = async () => {
    setErrorMsg(null);
    try {
      await openPdfBlob(idCardPdfApiPath(employee.id, true));
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleDownloadIdCard = async () => {
    setErrorMsg(null);
    try {
      await downloadPdfBlob(idCardPdfApiPath(employee.id), `id_card_${employee.id}.pdf`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const setField = (key: keyof EmployeePatch, value: string) => {
    setForm((prev) => ({
      ...prev,
      [key]: DIGIT_STRING_FIELDS.has(key) || INT_FIELDS.has(key)
        ? toAsciiDigits(value)
        : value,
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors([]);
    setSuccessInfo(null);

    // التحقق من صحة الرقم الوطني (11 رقماً) وحساب شام كاش (16 رقماً) عند وجودهما
    const nid = toAsciiDigits((form.national_id ?? '').trim());
    if (nid && !/^\d{11}$/.test(nid)) {
      setErrorMsg('الرقم الوطني يجب أن يتكون من 11 رقماً بالضبط.');
      return;
    }
    const sham = toAsciiDigits((form.sham_cash_account ?? '').trim());
    if (sham && !/^\d{16}$/.test(sham)) {
      setErrorMsg('رقم حساب شام كاش يجب أن يتكون من 16 رقماً بالضبط.');
      return;
    }

    // بناء كائن الفروقات فقط (Diff) لضمان سجل تغييرات دقيق
    const diff: Record<string, unknown> = {};
    for (const key of EDITABLE_FIELDS) {
      const origRaw = employee[key as keyof EmployeeDetail];
      const origStr = BOOL_FIELDS.has(key)
        ? origRaw
          ? 'true'
          : 'false'
        : origRaw === null || origRaw === undefined
          ? ''
          : String(origRaw);
      const currStr = (form[key] ?? '').trim();

      if (currStr !== origStr.trim()) {
        if (BOOL_FIELDS.has(key)) {
          diff[key] = currStr === 'true';
        } else if (currStr === '') {
          diff[key] = null;
        } else if (INT_FIELDS.has(key)) {
          const parsed = Number(toAsciiDigits(currStr));
          if (Number.isNaN(parsed)) {
            setErrorMsg(`القيمة المدخلة في الحقل (${key}) يجب أن تكون رقماً صحيحاً`);
            return;
          }
          diff[key] = parsed;
        } else {
          diff[key] = currStr;
        }
      }
    }

    if (Object.keys(diff).length === 0) {
      setSuccessInfo('لم يتم إجراء أي تعديل جديد على البيانات.');
      return;
    }

    if (changeReason.trim()) {
      diff.change_reason = changeReason.trim();
    }

    setSaving(true);
    try {
      const result = await patchEmployee(employee.id, diff as EmployeePatch);
      setChangeReason('');
      const notes: string[] = [
        `تم حفظ التعديلات بنجاح (${result.changed_fields.length} حقل).`,
      ];
      if (result.balances_recalculated > 0) {
        notes.push(`تم إعادة احتساب ${result.balances_recalculated} رصيد إجازة.`);
      }
      if (result.account_deactivated) {
        notes.push('تم تعطيل حساب دخول الموظف تلقائياً لإنهاء الخدمة.');
      }
      setSuccessInfo(notes.join(' '));
      onUpdated(result);
    } catch (err) {
      const parsed = extractErrorMessage(err);
      setErrorMsg(parsed.summary);
      setFieldErrors(parsed.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/30 outline-none text-xs font-semibold bg-white';
  const labelClass = 'block text-[11px] font-bold text-[#0B2E25] mb-1';

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs space-y-1">
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{errorMsg}</span>
          </div>
          {fieldErrors.length > 0 && (
            <ul className="list-disc list-inside pr-5 space-y-0.5 text-[11px]">
              {fieldErrors.map((fe, idx) => (
                <li key={idx}>
                  <strong>{fe.label || fe.field}:</strong> {fe.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {successInfo && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successInfo}</span>
        </div>
      )}

      {/* القسم 1: البيانات الشخصية */}
      <section className="space-y-3">
        <h3 className="text-xs font-extrabold text-[#9E824C] border-b border-[#BBA168]/30 pb-1.5">
          1. البيانات الشخصية والهوية
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className={labelClass}>الاسم الأول *</label>
            <input
              type="text"
              required
              value={form.first_name}
              onChange={(e) => setField('first_name', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>اسم الأب</label>
            <input
              type="text"
              value={form.father_name}
              onChange={(e) => setField('father_name', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>الكنية *</label>
            <input
              type="text"
              required
              value={form.last_name}
              onChange={(e) => setField('last_name', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>اسم الأم والكنية</label>
            <input
              type="text"
              value={form.mother_full_name}
              onChange={(e) => setField('mother_full_name', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>الرقم الوطني</label>
            <input
              type="text"
              dir="ltr"
              value={form.national_id}
              onChange={(e) => setField('national_id', e.target.value)}
              className={`${inputClass} font-mono text-right`}
            />
          </div>
          <div>
            <label className={labelClass}>الجنس</label>
            <select
              value={form.gender}
              onChange={(e) => setField('gender', e.target.value)}
              className={inputClass}
            >
              <option value="">— غير محدد —</option>
              <option value="ذكر">ذكر</option>
              <option value="أنثى">أنثى</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>تاريخ الميلاد</label>
            <input
              type="date"
              value={form.birth_date}
              onChange={(e) => setField('birth_date', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>مكان الولادة</label>
            <input
              type="text"
              value={form.birth_place}
              onChange={(e) => setField('birth_place', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>رقم السجل الذاتي</label>
            <input
              type="text"
              dir="ltr"
              value={form.self_registry_number}
              onChange={(e) =>
                setField('self_registry_number', e.target.value.replace(/\D/g, ''))
              }
              className={`${inputClass} font-mono text-right`}
            />
          </div>
          <div>
            <label className={labelClass}>رمز البصمة (Biometric ID)</label>
            <input
              type="text"
              dir="ltr"
              value={form.biometric_code}
              onChange={(e) => setField('biometric_code', e.target.value)}
              className={`${inputClass} font-mono text-right`}
            />
          </div>
          <div>
            <label className={labelClass}>رقم الهاتف *</label>
            <input
              type="text"
              required
              dir="ltr"
              value={form.phone_number}
              onChange={(e) => setField('phone_number', e.target.value)}
              className={`${inputClass} font-mono text-right`}
            />
          </div>
          <div>
            <label className={labelClass}>الحالة الاجتماعية</label>
            <select
              value={form.marital_status}
              onChange={(e) => setField('marital_status', e.target.value)}
              className={inputClass}
            >
              <option value="">— غير محدد —</option>
              {withLegacyOption(MARITAL_STATUS_OPTIONS, employee.marital_status).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* الإعفاء من البصمة */}
          <div className="sm:col-span-2 lg:col-span-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end p-3 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40">
            <label className="flex items-center gap-2 text-xs font-bold text-[#0B2E25] cursor-pointer py-2 shrink-0">
              <input
                type="checkbox"
                checked={form.is_biometric_exempt === 'true'}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setForm((prev) => ({
                    ...prev,
                    is_biometric_exempt: checked ? 'true' : 'false',
                    ...(checked ? {} : { biometric_exempt_reason: '' }),
                  }));
                }}
                className="w-4 h-4 accent-[#0B2E25]"
              />
              <span>معفى من البصمة</span>
            </label>
            {form.is_biometric_exempt === 'true' && (
              <div className="flex-1">
                <label className={labelClass}>سبب الإعفاء / رقم القرار</label>
                <input
                  type="text"
                  maxLength={255}
                  placeholder="مثال: قرار وزاري رقم ... / طبيعة عمل ميداني..."
                  value={form.biometric_exempt_reason}
                  onChange={(e) => setField('biometric_exempt_reason', e.target.value)}
                  className={inputClass}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* القسم 2: الوضع الوظيفي والتبعية الإدارية */}
      <section className="space-y-3">
        <h3 className="text-xs font-extrabold text-[#9E824C] border-b border-[#BBA168]/30 pb-1.5">
          2. التبعية الإدارية والتوصيف الوظيفي
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className={labelClass}>المحافظة</label>
            <select
              value={form.governorate_code}
              onChange={(e) => setField('governorate_code', e.target.value)}
              disabled={Boolean(employee.employee_code)}
              className={`${inputClass} disabled:bg-slate-100`}
            >
              <option value="">— اختر —</option>
              {governorates.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.name_ar} ({g.code})
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <OrgUnitCascadeSelect
              orgUnits={orgUnits}
              value={form.org_unit_id}
              onChange={(val) => setField('org_unit_id', val)}
            />
          </div>
          <div>
            <label className={labelClass}>الصفة الوظيفية</label>
            <select
              value={form.permanent_or_contract}
              onChange={(e) => setField('permanent_or_contract', e.target.value)}
              className={inputClass}
            >
              <option value="مثبت">مثبت</option>
              <option value="متعاقد">متعاقد</option>
            </select>
          </div>
          <div>
            <JobTitleCascadeInput
              orgUnitId={form.org_unit_id}
              value={form.job_title_name}
              onChange={(val) => setField('job_title_name', val)}
              className={inputClass}
              labelClassName={labelClass}
            />
          </div>
          <div>
            <label className={labelClass}>المسمى الوظيفي حسب الجهاز المركزي</label>
            <input
              type="text"
              value={form.central_agency_job_title}
              onChange={(e) => setField('central_agency_job_title', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>التصنيف الوظيفي</label>
            <input
              type="text"
              value={form.job_classification}
              onChange={(e) => setField('job_classification', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>الفئة الحالية</label>
            <select
              value={form.current_job_category}
              onChange={(e) => setField('current_job_category', e.target.value)}
              className={inputClass}
            >
              <option value="">— غير محدد —</option>
              {withLegacyOption(JOB_CATEGORY_OPTIONS, employee.current_job_category).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>نمط التوظيف</label>
            <input
              type="text"
              value={form.employment_pattern}
              onChange={(e) => setField('employment_pattern', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>المرتبة</label>
            <input
              type="text"
              value={form.job_rank}
              onChange={(e) => setField('job_rank', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>الدرجة</label>
            <input
              type="text"
              value={form.job_grade}
              onChange={(e) => setField('job_grade', e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>الوضع الوظيفي الحالي</label>
            <select
              value={form.employment_status}
              onChange={(e) => setField('employment_status', e.target.value)}
              className={inputClass}
            >
              <option value="">— غير محدد —</option>
              {withLegacyOption(EMPLOYMENT_STATUS_OPTIONS, employee.employment_status).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* القسم 3: التواريخ الوظيفية */}
      <section className="space-y-3">
        <h3 className="text-xs font-extrabold text-[#9E824C] border-b border-[#BBA168]/30 pb-1.5">
          3. التواريخ الوظيفية والخدمة
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className={labelClass}>المباشرة في الدولة *</label>
            <input
              type="date"
              required
              value={form.state_start_date}
              onChange={(e) => setField('state_start_date', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>تاريخ التعيين</label>
            <input
              type="date"
              value={form.hire_date}
              onChange={(e) => setField('hire_date', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>تاريخ المباشرة بالعمل</label>
            <input
              type="date"
              value={form.work_start_date}
              onChange={(e) => setField('work_start_date', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>المباشرة في الوزارة</label>
            <input
              type="date"
              value={form.ministry_start_date}
              onChange={(e) => setField('ministry_start_date', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>تاريخ إنهاء الخدمة</label>
            <input
              type="date"
              value={form.termination_date}
              onChange={(e) => setField('termination_date', e.target.value)}
              className={`${inputClass} border-red-200`}
            />
          </div>
        </div>
      </section>

      {/* القسم 4: القيد المدني والسكن والعائلة */}
      <section className="space-y-3">
        <h3 className="text-xs font-extrabold text-[#9E824C] border-b border-[#BBA168]/30 pb-1.5">
          4. القيد المدني والسكن والعائلة
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className={labelClass}>البلد</label>
            <input
              type="text"
              value={form.country}
              onChange={(e) => setField('country', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>محافظة القيد</label>
            <select
              value={form.civil_reg_governorate}
              onChange={(e) => setField('civil_reg_governorate', e.target.value)}
              className={inputClass}
            >
              <option value="">— غير محدد —</option>
              {withLegacyOption(SYRIAN_GOVERNORATES, employee.civil_reg_governorate).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>أمانة السجل المدني</label>
            <input
              type="text"
              value={form.civil_reg_secretariat}
              onChange={(e) => setField('civil_reg_secretariat', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>محل ورقم القيد</label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                placeholder="المحل"
                value={form.civil_reg_place}
                onChange={(e) => setField('civil_reg_place', e.target.value)}
                className={inputClass}
              />
              <input
                type="text"
                dir="ltr"
                placeholder="الرقم"
                value={form.civil_reg_number}
                onChange={(e) => setField('civil_reg_number', e.target.value)}
                className={`${inputClass} font-mono text-right`}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>محافظة السكن</label>
            <select
              value={form.residence_governorate}
              onChange={(e) => setField('residence_governorate', e.target.value)}
              className={inputClass}
            >
              <option value="">— غير محدد —</option>
              {withLegacyOption(SYRIAN_GOVERNORATES, employee.residence_governorate).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>المدينة / المنطقة</label>
            <input
              type="text"
              value={form.residence_city_region}
              onChange={(e) => setField('residence_city_region', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>عدد الزوجات</label>
            <input
              type="text"
              dir="ltr"
              value={form.wives_count}
              onChange={(e) =>
                setField('wives_count', e.target.value.replace(/\D/g, ''))
              }
              className={`${inputClass} font-mono text-right`}
            />
          </div>
          <div>
            <label className={labelClass}>عدد الأولاد</label>
            <input
              type="text"
              dir="ltr"
              value={form.children_count}
              onChange={(e) =>
                setField('children_count', e.target.value.replace(/\D/g, ''))
              }
              className={`${inputClass} font-mono text-right`}
            />
          </div>

          <div className="sm:col-span-2">
            <label className={labelClass}>العنوان التفصيلي</label>
            <input
              type="text"
              value={form.residence_address_detail}
              onChange={(e) => setField('residence_address_detail', e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>تفاصيل الأولاد</label>
            <input
              type="text"
              value={form.children_details}
              onChange={(e) => setField('children_details', e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      {/* القسم 5: الحسابات المالية والملاحظات */}
      <section className="space-y-3">
        <h3 className="text-xs font-extrabold text-[#9E824C] border-b border-[#BBA168]/30 pb-1.5">
          5. الحسابات الإلكترونية والملاحظات المركزية
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>الحساب الإلكتروني / البريد</label>
            <input
              type="text"
              dir="ltr"
              value={form.electronic_account}
              onChange={(e) => setField('electronic_account', e.target.value)}
              className={`${inputClass} text-right`}
            />
          </div>
          <div>
            <label className={labelClass}>حساب شام كاش (ShamCash)</label>
            <input
              type="text"
              dir="ltr"
              value={form.sham_cash_account}
              onChange={(e) => setField('sham_cash_account', e.target.value)}
              className={`${inputClass} font-mono text-right`}
            />
          </div>
          <div>
            <label className={labelClass}>تفاصيل الوضع الوظيفي</label>
            <textarea
              rows={2}
              value={form.status_details}
              onChange={(e) => setField('status_details', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>ملاحظات الإدارة المركزية</label>
            <textarea
              rows={2}
              value={form.central_notes}
              onChange={(e) => setField('central_notes', e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      {/* قسم: صورة الهوية (PDF) */}
      <section className="space-y-3">
        <h3 className="text-xs font-extrabold text-[#9E824C] border-b border-[#BBA168]/30 pb-1.5">
          6. صورة الهوية (PDF)
        </h3>
        <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#BBA168]/50 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end flex-wrap">
          <div className="flex-1 min-w-[200px]">
            <label className={labelClass}>
              {employee.has_id_card_pdf ? 'استبدال صورة الهوية (PDF فقط)' : 'رفع صورة الهوية (PDF فقط)'}
            </label>
            <input
              ref={idCardPdfRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setIdCardPdf(e.target.files?.[0] || null)}
              className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#0B2E25] file:text-[#CEB682] file:text-xs file:font-bold file:cursor-pointer"
            />
          </div>
          <button
            type="button"
            onClick={handleUploadIdCard}
            disabled={!idCardPdf || uploadingIdCard}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
          >
            <FileUp className="w-4 h-4" />
            <span>{uploadingIdCard ? 'جاري الرفع...' : 'رفع / استبدال PDF'}</span>
          </button>
          {employee.has_id_card_pdf && (
            <>
              <button
                type="button"
                onClick={handlePreviewIdCard}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border-2 border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold cursor-pointer shrink-0"
              >
                <FileText className="w-4 h-4" />
                <span>معاينة</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadIdCard}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#9E824C] text-[#9E824C] hover:bg-[#F4EFE2] text-xs font-bold cursor-pointer shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>تنزيل</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* شريط الحفظ وسبب التعديل */}
      <div className="p-4 rounded-2xl bg-[#FAF7F0] border-2 border-[#BBA168]/60 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end justify-between">
        <div className="flex-1">
          <label className="flex items-center gap-1.5 text-xs font-bold text-[#0B2E25] mb-1">
            <Info className="w-3.5 h-3.5 text-[#9E824C]" />
            <span>سبب التعديل (يُسجّل تلقائياً في سجل التغييرات — اختياري)</span>
          </label>
          <input
            type="text"
            maxLength={255}
            placeholder="مثال: تصحيح رقم الهاتف بناءً على طلب الموظف أو تحديث قرار نقل..."
            value={changeReason}
            onChange={(e) => setChangeReason(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#BBA168]/60 bg-white focus:border-[#0B2E25] text-xs font-semibold"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'جاري حفظ التعديلات...' : 'حفظ التغييرات'}</span>
        </button>
      </div>
    </form>
  );
}