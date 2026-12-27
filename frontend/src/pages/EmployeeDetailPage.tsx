import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  User,
  GraduationCap,
  BookOpen,
  Briefcase,
  History,
  Sparkles,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  X,
  KeyRound,
  RotateCcw,
} from 'lucide-react';
import { extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  assignAppointmentCategory,
  fetchEmployeeChanges,
  fetchEmployeeDetail,
  regenerateEmployeeCode,
} from '../services/employees';
import { fetchAssignments } from '../services/employeeFiles';
import {
  fetchAppointmentCategories,
  fetchGovernorates,
  fetchOrgUnits,
} from '../services/lookups';
import { ProfileTab } from '../components/employee/ProfileTab';
import { QualificationsTab } from '../components/employee/QualificationsTab';
import { TrainingsTab } from '../components/employee/TrainingsTab';
import { AssignmentsTab } from '../components/employee/AssignmentsTab';
import { ChangesTab } from '../components/employee/ChangesTab';
import type { ChangeLogRead, EmployeeDetail } from '../types/employee';
import type { AssignmentRead } from '../types/employeeFiles';
import type { AppointmentCategory, Governorate, OrgUnit } from '../types/org';

type TabKey = 'profile' | 'qualifications' | 'trainings' | 'assignments' | 'changes';

export function EmployeeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const employeeId = Number(id);
  const { hasRole } = useAuth();
  const canRegenerateCode = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR');

  const [employee, setEmployee] = useState<EmployeeDetail | null>(null);
  const [assignments, setAssignments] = useState<AssignmentRead[]>([]);
  const [changes, setChanges] = useState<ChangeLogRead[]>([]);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [categories, setCategories] = useState<AppointmentCategory[]>([]);

  const [activeTab, setActiveTab] = useState<TabKey>('profile');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // نافذة توليد الكود الذاتي إن لم يكن مولداً
  const [codeModalOpen, setCodeModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  // نافذة إلغاء وإعادة توليد الكود وفق التسلسل (للأدمن و HR المركزية فقط)
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenGov, setRegenGov] = useState('');
  const [regenCategory, setRegenCategory] = useState('');
  const [regenReason, setRegenReason] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!employeeId || Number.isNaN(employeeId)) {
      setErrorMsg('معرّف الموظف غير صالح');
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const [detail, assignList, changeList, govs, units, cats] = await Promise.all([
        fetchEmployeeDetail(employeeId),
        fetchAssignments(employeeId).catch(() => []),
        fetchEmployeeChanges(employeeId).catch(() => []),
        fetchGovernorates().catch(() => []),
        fetchOrgUnits().catch(() => []),
        fetchAppointmentCategories().catch(() => []),
      ]);
      setEmployee(detail);
      setAssignments(assignList);
      setChanges(changeList);
      setGovernorates(govs);
      setOrgUnits(units);
      setCategories(cats);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const compatibleCategories = useMemo(() => {
    if (!employee?.permanent_or_contract) return categories;
    const matched = categories.filter(
      (c) => c.employment_type === employee.permanent_or_contract
    );
    return matched.length > 0 ? matched : categories;
  }, [categories, employee]);

  const selectedRegenCatObj = useMemo(
    () => categories.find((c) => c.code === regenCategory) || null,
    [categories, regenCategory]
  );

  const handleAssignCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!employee || !selectedCategory) return;
    setAssignError(null);
    setAssigning(true);
    try {
      const updated = await assignAppointmentCategory(employee.id, selectedCategory);
      setEmployee(updated);
      setCodeModalOpen(false);
      setSelectedCategory('');
      const updatedChanges = await fetchEmployeeChanges(employee.id).catch(() => changes);
      setChanges(updatedChanges);
    } catch (err) {
      setAssignError(extractErrorMessage(err).summary);
    } finally {
      setAssigning(false);
    }
  };

  const openRegenerateModal = () => {
    if (!employee) return;
    setRegenGov(employee.governorate_code || '');
    setRegenCategory(employee.appointment_category_code || '');
    setRegenReason('');
    setRegenError(null);
    setRegenOpen(true);
  };

  const handleRegenerateCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!employee || !regenGov || !regenCategory || regenReason.trim().length < 3) return;
    setRegenError(null);
    setRegenerating(true);
    try {
      const res = await regenerateEmployeeCode(employee.id, {
        governorate_code: regenGov,
        appointment_category_code: regenCategory,
        reason: regenReason.trim(),
      });
      setEmployee(res.employee);
      setRegenOpen(false);
      setSuccessMsg(
        `تم إلغاء الكود القديم (${res.old_employee_code || '—'}) وتوليد الكود الجديد وفق التسلسل: ${res.new_employee_code}`
      );
      const updatedChanges = await fetchEmployeeChanges(employee.id).catch(() => changes);
      setChanges(updatedChanges);
    } catch (err) {
      setRegenError(extractErrorMessage(err).summary);
    } finally {
      setRegenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-[#BBA168]/40 p-14 text-center space-y-2">
        <div className="w-9 h-9 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin mx-auto" />
        <p className="text-xs font-bold text-slate-500">جاري تحميل البطاقة الذاتية للموظف...</p>
      </div>
    );
  }

  if (errorMsg || !employee) {
    return (
      <div className="space-y-4">
        <Link
          to="/employees"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B2E25] hover:text-[#9E824C]"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى سجل الموظفين</span>
        </Link>
        <div className="p-6 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMsg || 'تعذر العثور على الموظف المطلوب'}</span>
        </div>
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; icon: typeof User; count?: number }> = [
    { key: 'profile', label: 'البيانات الذاتية والوظيفية', icon: User },
    {
      key: 'qualifications',
      label: 'المؤهلات العلمية',
      icon: GraduationCap,
      count: employee.qualifications.length,
    },
    {
      key: 'trainings',
      label: 'الدورات التدريبية',
      icon: BookOpen,
      count: employee.trainings.length,
    },
    {
      key: 'assignments',
      label: 'التكليفات والنقل',
      icon: Briefcase,
      count: assignments.length,
    },
    {
      key: 'changes',
      label: 'سجل التغييرات',
      icon: History,
      count: changes.length,
    },
  ];

  return (
    <div className="space-y-5">
      {/* شريط التنقل العلوي */}
      <div className="flex items-center justify-between">
        <Link
          to="/employees"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B2E25] hover:text-[#9E824C]"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى سجل الموظفين</span>
        </Link>

        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#BBA168]/50 text-xs font-bold text-[#0B2E25] hover:bg-[#FAF7F0] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>تحديث البطاقة</span>
        </button>
      </div>

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border-2 border-emerald-300 text-emerald-900 text-xs font-bold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* بطاقة الملخص العلوية بهوية الوزارة */}
      <div className="bg-gradient-to-l from-[#0B2E25] to-[#114235] rounded-2xl p-6 text-white border-2 border-[#BBA168] shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {employee.employee_code ? (
              <>
                <span
                  dir="ltr"
                  className="font-mono font-extrabold text-xs px-3 py-1 rounded-lg bg-[#BBA168] text-[#061F18]"
                >
                  {employee.employee_code}
                </span>
                {canRegenerateCode && (
                  <button
                    type="button"
                    onClick={openRegenerateModal}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-300/95 hover:bg-amber-200 text-[#061F18] font-extrabold text-[11px] cursor-pointer transition-colors"
                    title="إلغاء الكود القديم وتوليد كود جديد وفق التسلسل"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>إلغاء وإعادة توليد الكود</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => setCodeModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-300 hover:bg-amber-200 text-[#061F18] font-extrabold text-xs cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>توليد الكود الذاتي الآن</span>
              </button>
            )}

            <span
              className="font-mono text-xs px-2.5 py-1 rounded-lg bg-white/10 text-[#CEB682] border border-[#BBA168]/40"
              dir="ltr"
            >
              #{employee.formatted_serial}
            </span>

            {employee.permanent_or_contract && (
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white/10 text-white">
                {employee.permanent_or_contract}
              </span>
            )}
          </div>

          <h1 className="text-xl sm:text-2xl font-extrabold">
            {employee.full_name_spaced}
          </h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200">
            <span>المسمى: {employee.job_title_name || '—'}</span>
            <span>•</span>
            <span>
              الهاتف: <span className="font-mono" dir="ltr">{employee.phone_number}</span>
            </span>
            {employee.age !== null && (
              <>
                <span>•</span>
                <span>العمر: {employee.age} سنة</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col items-start lg:items-end gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#061F18]/60 border border-[#BBA168]/40">
            {employee.account_user_id ? (
              employee.account_active ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span className="text-emerald-200 font-bold">حساب البوابة فعّال</span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-red-400" />
                  <span className="text-red-200 font-bold">حساب البوابة موقوف</span>
                </>
              )
            ) : (
              <span className="text-slate-300 font-semibold">لا يوجد حساب بوابة موظف</span>
            )}
          </div>
          <span className="text-[11px] text-[#CEB682]">
            الوضع: {employee.employment_status || 'فعّال'}
          </span>
        </div>
      </div>

      {/* شريط التبويبات */}
      <div className="bg-white rounded-2xl border border-[#BBA168]/40 shadow-xs overflow-hidden">
        <div className="flex overflow-x-auto border-b border-[#BBA168]/30 bg-[#FAF7F0]/70 px-3 pt-2 gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 px-4 py-3 text-xs font-bold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[#0B2E25] text-[#0B2E25] bg-white rounded-t-xl'
                    : 'border-transparent text-slate-600 hover:text-[#0B2E25]'
                }`}
              >
                <Icon className="w-4 h-4 text-[#9E824C]" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                      isActive
                        ? 'bg-[#0B2E25] text-[#CEB682]'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* محتوى التبويب النشط */}
        <div className="p-6">
          {activeTab === 'profile' && (
            <ProfileTab
              employee={employee}
              governorates={governorates}
              orgUnits={orgUnits}
              onUpdated={async (res) => {
                setEmployee(res.employee);
                const updatedChanges = await fetchEmployeeChanges(employee.id).catch(
                  () => changes
                );
                setChanges(updatedChanges);
              }}
            />
          )}

          {activeTab === 'qualifications' && (
            <QualificationsTab
              employeeId={employee.id}
              items={employee.qualifications}
              onChanged={loadAll}
            />
          )}

          {activeTab === 'trainings' && (
            <TrainingsTab
              employeeId={employee.id}
              items={employee.trainings}
              onChanged={loadAll}
            />
          )}

          {activeTab === 'assignments' && (
            <AssignmentsTab
              employeeId={employee.id}
              items={assignments}
              onChanged={loadAll}
            />
          )}

          {activeTab === 'changes' && <ChangesTab items={changes} />}
        </div>
      </div>

      {/* نافذة توليد الكود الذاتي لأول مرة */}
      {codeModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-md shadow-2xl overflow-hidden">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4" />
                <h3 className="font-bold text-sm">تحديد فئة التعيين وتوليد الكود</h3>
              </div>
              <button
                type="button"
                onClick={() => setCodeModalOpen(false)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAssignCode} className="p-5 space-y-4">
              {assignError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {assignError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                  اختر فئة التعيين *
                </label>
                <select
                  required
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-bold bg-white"
                >
                  <option value="">اختر الفئة...</option>
                  {compatibleCategories.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.label_ar} ({c.employment_type})
                    </option>
                  ))}
                </select>
                {selectedCategory && (
                  <p className="mt-2 text-[11px] font-bold text-[#9E824C]">
                    الكود الذي سيُثبت:{' '}
                    <span className="font-mono text-[#0B2E25]" dir="ltr">
                      {employee.governorate_code}-{selectedCategory}-{employee.formatted_serial}
                    </span>
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCodeModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={assigning || !selectedCategory}
                  className="px-5 py-2 rounded-xl bg-[#0B2E25] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {assigning ? 'جاري التثبيت...' : 'تثبيت وتوليد الكود'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة إلغاء الكود القديم وتوليد كود جديد وفق التسلسل (للأدمن و HR المركزية فقط) */}
      {regenOpen && canRegenerateCode && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-md shadow-2xl overflow-hidden">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4" />
                <h3 className="font-bold text-sm">إلغاء الكود القديم وإعادة التوليد</h3>
              </div>
              <button
                type="button"
                onClick={() => setRegenOpen(false)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegenerateCode} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-[11px] leading-relaxed flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  سيتم إلغاء الكود الحالي{' '}
                  <strong className="font-mono" dir="ltr">
                    {employee.employee_code}
                  </strong>{' '}
                  وتوثيقه في سجل التغييرات والتدقيق الأمني، وإصدار{' '}
                  <strong>كود جديد برقم تسلسلي جديد</strong> وفق التسلسل العام دون إعادة استخدام الرقم الملغى.
                </div>
              </div>

              {regenError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {regenError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  المحافظة المعتمدة للكود الجديد *
                </label>
                <select
                  required
                  value={regenGov}
                  onChange={(e) => setRegenGov(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-bold bg-white"
                >
                  <option value="">اختر المحافظة...</option>
                  {governorates.map((g) => (
                    <option key={g.code} value={g.code}>
                      {g.name_ar} ({g.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  فئة التعيين المعتمدة للكود الجديد *
                </label>
                <select
                  required
                  value={regenCategory}
                  onChange={(e) => setRegenCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-bold bg-white"
                >
                  <option value="">اختر الفئة...</option>
                  {categories.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.label_ar} ({c.employment_type})
                    </option>
                  ))}
                </select>
                {selectedRegenCatObj && (
                  <p className="mt-1.5 text-[11px] text-slate-600">
                    الصفة الوظيفية ستُضبط تلقائياً على:{' '}
                    <strong className="text-[#0B2E25]">
                      {selectedRegenCatObj.employment_type}
                    </strong>
                  </p>
                )}
              </div>

              {regenGov && regenCategory && (
                <div className="p-2.5 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/50 text-[11px] font-bold text-[#0B2E25]">
                  صيغة الكود الجديد:{' '}
                  <span className="font-mono text-[#9E824C]" dir="ltr">
                    {regenGov}-{regenCategory}-[التسلسل التالي]
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  سبب الإلغاء وإعادة التوليد * (إلزامي للتدقيق)
                </label>
                <textarea
                  required
                  minLength={3}
                  maxLength={255}
                  rows={2}
                  value={regenReason}
                  onChange={(e) => setRegenReason(e.target.value)}
                  placeholder="مثال: خطأ في إدخال فئة التعيين أو المحافظة عند إنشاء البطاقة..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRegenOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={
                    regenerating || !regenGov || !regenCategory || regenReason.trim().length < 3
                  }
                  className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {regenerating ? 'جاري إعادة التوليد...' : 'تأكيد الإلغاء وتوليد كود جديد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}