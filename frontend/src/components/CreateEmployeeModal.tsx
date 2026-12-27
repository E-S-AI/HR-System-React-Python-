import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  X,
  UserPlus,
  AlertCircle,
  CheckCircle2,
  Copy,
  Check,
  KeyRound,
  AlertTriangle,
} from 'lucide-react';
import { extractErrorMessage, toAsciiDigits } from '../lib/api';
import { createEmployee } from '../services/employees';
import { uploadIdCardPdf } from '../services/employeeFiles';
import { EMPLOYMENT_STATUS_OPTIONS } from '../lib/employeeOptions';
import type { EmployeeCreate, EmployeeCreated } from '../types/employee';
import type { AppointmentCategory, Governorate, OrgUnit } from '../types/org';
import { OrgUnitCascadeSelect } from './OrgUnitCascadeSelect';
import { JobTitleCascadeInput } from './JobTitleCascadeInput';

interface CreateEmployeeModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (result: EmployeeCreated) => void;
  governorates: Governorate[];
  categories: AppointmentCategory[];
  orgUnits: OrgUnit[];
}

export function CreateEmployeeModal({
  open,
  onClose,
  onCreated,
  governorates,
  categories,
  orgUnits,
}: CreateEmployeeModalProps) {
  const [governorateCode, setGovernorateCode] = useState('');
  const [orgUnitId, setOrgUnitId] = useState('');
  const [permanentOrContract, setPermanentOrContract] = useState<'مثبت' | 'متعاقد'>('مثبت');
  const [categoryCode, setCategoryCode] = useState('');

  const [firstName, setFirstName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [lastName, setLastName] = useState('');
  const [motherFullName, setMotherFullName] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [shamCashAccount, setShamCashAccount] = useState('');
  const [gender, setGender] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');

  const [jobTitleName, setJobTitleName] = useState('');
  const [centralAgencyJobTitle, setCentralAgencyJobTitle] = useState('');
  const [employmentStatus, setEmploymentStatus] = useState('قائم على رأس عمله');
  const [stateStartDate, setStateStartDate] = useState('');
  const [hireDate, setHireDate] = useState('');
  const [biometricCode, setBiometricCode] = useState('');
  const [selfRegistryNumber, setSelfRegistryNumber] = useState('');

  const [enableAccount, setEnableAccount] = useState(false);
  const [accountPassword, setAccountPassword] = useState('');
  const [grantLeaveBalance, setGrantLeaveBalance] = useState(true);
  const idCardPdfRef = useRef<HTMLInputElement>(null);
  const [idCardPdf, setIdCardPdf] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Array<{ field: string; label?: string; message: string }>
  >([]);

  const [createdResult, setCreatedResult] = useState<EmployeeCreated | null>(null);
  const [copiedPin, setCopiedPin] = useState(false);

  // تحديد المحافظة تلقائياً لحسابات الفرعيات (عند وجود محافظة واحدة فقط ضمن النطاق)
  useEffect(() => {
    if (governorates.length === 1 && !governorateCode) {
      setGovernorateCode(governorates[0].code);
    }
  }, [governorates, governorateCode]);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.employment_type === permanentOrContract),
    [categories, permanentOrContract]
  );

  if (!open) return null;

  const handleOrgUnitChange = (newUnitId: string) => {
    setOrgUnitId(newUnitId);
    setJobTitleName('');
    if (newUnitId && !governorateCode) {
      const unit = orgUnits.find((u) => String(u.id) === newUnitId);
      if (unit?.governorate_code) {
        setGovernorateCode(unit.governorate_code);
      }
    }
  };

  const resetForm = () => {
    setGovernorateCode(governorates.length === 1 ? governorates[0].code : '');
    setOrgUnitId('');
    setPermanentOrContract('مثبت');
    setCategoryCode('');
    setFirstName('');
    setFatherName('');
    setLastName('');
    setMotherFullName('');
    setNationalId('');
    setShamCashAccount('');
    setGender('');
    setBirthDate('');
    setPhoneNumber('');
    setJobTitleName('');
    setCentralAgencyJobTitle('');
    setEmploymentStatus('قائم على رأس عمله');
    setStateStartDate('');
    setHireDate('');
    setBiometricCode('');
    setSelfRegistryNumber('');
    setEnableAccount(false);
    setAccountPassword('');
    setGrantLeaveBalance(true);
    setIdCardPdf(null);
    if (idCardPdfRef.current) idCardPdfRef.current.value = '';
    setErrorMsg(null);
    setFieldErrors([]);
    setCreatedResult(null);
    setCopiedPin(false);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleCopyPin = async (pin: string) => {
    try {
      await navigator.clipboard.writeText(pin);
      setCopiedPin(true);
      setTimeout(() => setCopiedPin(false), 2000);
    } catch {
      // النسخ اليدوي متاح عبر select-all
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors([]);
    setSubmitting(true);

    try {
      const payload: EmployeeCreate = {
        governorate_code: governorateCode,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone_number: toAsciiDigits(phoneNumber).trim(),
        state_start_date: stateStartDate,
        permanent_or_contract: permanentOrContract,
        grant_leave_balance: grantLeaveBalance,
        national_id: toAsciiDigits(nationalId).trim(),
        sham_cash_account: toAsciiDigits(shamCashAccount).trim(),
      };

      if (orgUnitId) payload.org_unit_id = Number(orgUnitId);
      if (categoryCode) payload.appointment_category_code = categoryCode;
      if (fatherName.trim()) payload.father_name = fatherName.trim();
      if (motherFullName.trim()) payload.mother_full_name = motherFullName.trim();
      if (gender) payload.gender = gender;
      if (birthDate) payload.birth_date = birthDate;
      if (jobTitleName.trim()) payload.job_title_name = jobTitleName.trim();
      if (centralAgencyJobTitle.trim())
        payload.central_agency_job_title = centralAgencyJobTitle.trim();
      if (employmentStatus.trim()) payload.employment_status = employmentStatus.trim();
      if (hireDate) payload.hire_date = hireDate;
      if (biometricCode.trim()) payload.biometric_code = toAsciiDigits(biometricCode).trim();
      if (selfRegistryNumber.trim()) {
        const parsed = Number(toAsciiDigits(selfRegistryNumber).trim());
        if (!Number.isNaN(parsed)) payload.self_registry_number = parsed;
      }
      if (enableAccount) {
        payload.create_account = { password: accountPassword };
      }

      const result = await createEmployee(payload);
      if (idCardPdf) {
        try {
          await uploadIdCardPdf(result.employee.id, idCardPdf);
        } catch (uploadErr) {
          const parsedUp = extractErrorMessage(uploadErr);
          result.warnings = [...result.warnings, `تعذر رفع صورة الهوية: ${parsedUp.summary}`];
        }
      }
      setIdCardPdf(null);
      if (idCardPdfRef.current) idCardPdfRef.current.value = '';
      setCreatedResult(result);
      onCreated(result);
    } catch (err) {
      const parsed = extractErrorMessage(err);
      setErrorMsg(parsed.summary);
      setFieldErrors(parsed.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-3xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* الترويسة */}
        <div className="bg-[#0B2E25] text-[#CEB682] px-6 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-5 h-5" />
            <h3 className="font-bold text-sm">
              {createdResult ? 'تم تسجيل الموظف بنجاح' : 'إضافة بطاقة موظف جديد'}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* المحتوى */}
        {createdResult ? (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-extrabold text-emerald-900">
                  تم حفظ بطاقة: {createdResult.employee.full_name_spaced}
                </p>
                <div className="flex flex-wrap gap-2 text-xs text-emerald-800">
                  <span>
                    الرقم التسلسلي:{' '}
                    <strong className="font-mono" dir="ltr">
                      {createdResult.employee.formatted_serial}
                    </strong>
                  </span>
                  <span>•</span>
                  <span>
                    الكود الوظيفي:{' '}
                    <strong className="font-mono" dir="ltr">
                      {createdResult.employee.employee_code || 'بانتظار تحديد الفئة'}
                    </strong>
                  </span>
                  {createdResult.balance_granted && (
                    <>
                      <span>•</span>
                      <span className="font-bold">تم منح رصيد الإجازات السنوي تلقائياً</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {createdResult.account && (
              <div className="p-5 rounded-2xl bg-[#FAF7F0] border-2 border-[#BBA168] space-y-3">
                <div className="flex items-center gap-2 text-[#0B2E25] font-extrabold text-sm">
                  <KeyRound className="w-5 h-5 text-[#9E824C]" />
                  <span>بيانات دخول بوابة الموظف (احفظ الـ PIN الآن — يظهر مرة واحدة فقط)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-xl border border-slate-200">
                    <span className="text-slate-500 font-semibold block">رقم الهاتف للدخول</span>
                    <span className="font-mono font-bold text-sm text-[#0B2E25]" dir="ltr">
                      {createdResult.account.phone_number}
                    </span>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-[#BBA168] flex items-center justify-between">
                    <div>
                      <span className="text-slate-500 font-semibold block">
                        الرمز السري الثابت (PIN)
                      </span>
                      <span
                        className="font-mono font-extrabold text-xl tracking-[0.25em] text-[#0B2E25] select-all"
                        dir="ltr"
                      >
                        {createdResult.account.static_pin}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyPin(createdResult.account!.static_pin)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B2E25] text-[#CEB682] text-xs font-bold cursor-pointer"
                    >
                      {copiedPin ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>نسخ</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {createdResult.warnings.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>ملاحظات وتنبيهات النظام:</span>
                </p>
                <ul className="list-disc list-inside text-xs text-amber-800 space-y-0.5">
                  {createdResult.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/60 text-xs font-bold cursor-pointer"
              >
                إضافة موظف آخر
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
              >
                إغلاق والعودة للجدول
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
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

            {/* القسم 1 */}
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold text-[#9E824C] border-b border-[#BBA168]/30 pb-1.5">
                1. البيانات الشخصية والهوية
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    الاسم الأول *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    اسم الأب
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    الكنية / الشهرة *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    اسم الأم والكنية
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={motherFullName}
                    onChange={(e) => setMotherFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    الرقم الوطني *
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    maxLength={11}
                    pattern="\d{11}"
                    title="11 رقماً بالضبط"
                    placeholder="11 رقماً"
                    value={nationalId}
                    onChange={(e) =>
                      setNationalId(
                        toAsciiDigits(e.target.value).replace(/\D/g, '').slice(0, 11)
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-semibold text-right"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    رقم حساب شام كاش *
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    maxLength={16}
                    pattern="\d{16}"
                    title="16 رقماً بالضبط"
                    placeholder="16 رقماً"
                    value={shamCashAccount}
                    onChange={(e) =>
                      setShamCashAccount(
                        toAsciiDigits(e.target.value).replace(/\D/g, '').slice(0, 16)
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-semibold text-right"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    رقم الهاتف *
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    maxLength={30}
                    placeholder="09XXXXXXXX"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(toAsciiDigits(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-semibold text-right"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    الجنس
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                  >
                    <option value="">— غير محدد —</option>
                    <option value="ذكر">ذكر</option>
                    <option value="أنثى">أنثى</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    تاريخ الميلاد
                  </label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    رقم السجل الذاتي
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={selfRegistryNumber}
                    onChange={(e) =>
                      setSelfRegistryNumber(toAsciiDigits(e.target.value).replace(/\D/g, ''))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-semibold text-right"
                  />
                </div>
              </div>
            </div>

            {/* القسم 2 */}
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold text-[#9E824C] border-b border-[#BBA168]/30 pb-1.5">
                2. التبعية الإدارية والكود الوظيفي
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    المحافظة *
                  </label>
                  <select
                    required
                    value={governorateCode}
                    onChange={(e) => setGovernorateCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                  >
                    {governorates.length !== 1 && (
                      <option value="">اختر المحافظة...</option>
                    )}
                    {governorates.map((g) => (
                      <option key={g.code} value={g.code}>
                        {g.name_ar} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    الصفة الوظيفية *
                  </label>
                  <select
                    value={permanentOrContract}
                    onChange={(e) => {
                      setPermanentOrContract(e.target.value as 'مثبت' | 'متعاقد');
                      setCategoryCode('');
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                  >
                    <option value="مثبت">مثبت</option>
                    <option value="متعاقد">متعاقد</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    فئة التعيين (تولّد الكود فوراً)
                  </label>
                  <select
                    value={categoryCode}
                    onChange={(e) => setCategoryCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                  >
                    <option value="">— لاحقاً (تأجيل توليد الكود) —</option>
                    {filteredCategories.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.label_ar}
                      </option>
                    ))}
                  </select>
                </div>

                {/* المستويات التنظيمية المترابطة */}
                <div className="sm:col-span-3">
                  <OrgUnitCascadeSelect
                    orgUnits={orgUnits}
                    value={orgUnitId}
                    onChange={handleOrgUnitChange}
                  />
                </div>

                {/* المسمى الوظيفي المرتبط بالوحدة المختارة */}
                <div className="sm:col-span-2">
                  <JobTitleCascadeInput
                    orgUnitId={orgUnitId}
                    value={jobTitleName}
                    onChange={setJobTitleName}
                    labelClassName="block text-xs font-bold text-[#0B2E25] mb-1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    رمز البصمة (Biometric ID)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={50}
                    value={biometricCode}
                    onChange={(e) => setBiometricCode(toAsciiDigits(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-semibold text-right"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    المسمى الوظيفي حسب الجهاز المركزي
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={centralAgencyJobTitle}
                    onChange={(e) => setCentralAgencyJobTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    تاريخ المباشرة في الدولة *
                  </label>
                  <input
                    type="date"
                    required
                    value={stateStartDate}
                    onChange={(e) => setStateStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    تاريخ التعيين
                  </label>
                  <input
                    type="date"
                    value={hireDate}
                    onChange={(e) => setHireDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    الوضع الوظيفي الحالي
                  </label>
                  <select
                    value={employmentStatus}
                    onChange={(e) => setEmploymentStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                  >
                    {EMPLOYMENT_STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    صورة الهوية (PDF فقط - اختياري)
                  </label>
                  <input
                    ref={idCardPdfRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => setIdCardPdf(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#0B2E25] file:text-[#CEB682] file:text-xs file:font-bold file:cursor-pointer"
                  />
                  {idCardPdf && (
                    <p className="text-[10px] text-slate-500 mt-1">
                      سيتم رفع الملف: {idCardPdf.name}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* القسم 3 */}
            <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#BBA168]/50 space-y-3">
              <h4 className="text-xs font-extrabold text-[#0B2E25]">
                3. إعدادات التفعيل التلقائي عند الحفظ
              </h4>

              <div className="flex flex-col sm:flex-row gap-4">
                <label className="flex items-center gap-2 text-xs font-bold text-[#0B2E25] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={grantLeaveBalance}
                    onChange={(e) => setGrantLeaveBalance(e.target.checked)}
                    className="w-4 h-4 accent-[#0B2E25]"
                  />
                  <span>منح رصيد الإجازات السنوي للسنة الحالية تلقائياً</span>
                </label>

                <label className="flex items-center gap-2 text-xs font-bold text-[#0B2E25] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableAccount}
                    onChange={(e) => setEnableAccount(e.target.checked)}
                    className="w-4 h-4 accent-[#0B2E25]"
                  />
                  <span>إنشاء حساب بوابة موظف (توليد PIN تلقائي)</span>
                </label>
              </div>

              {enableAccount && (
                <div className="pt-2">
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    كلمة مرور حساب الموظف (8 محارف على الأقل) *
                  </label>
                  <input
                    type="password"
                    required={enableAccount}
                    minLength={8}
                    maxLength={128}
                    placeholder="أدخل كلمة مرور أولية للموظف..."
                    value={accountPassword}
                    onChange={(e) => setAccountPassword(e.target.value)}
                    className="w-full sm:max-w-sm px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#0B2E25] text-xs"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'جاري التسجيل...' : 'حفظ بطاقة الموظف'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}