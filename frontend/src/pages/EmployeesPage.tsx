import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserPlus,
  Search,
  RefreshCw,
  ArrowUpDown,
  KeyRound,
  AlertCircle,
  Eye,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  X,
  Filter,
  CheckCircle2,
} from 'lucide-react';
import { extractErrorMessage } from '../lib/api';
import {
  assignAppointmentCategory,
  fetchEmployees,
} from '../services/employees';
import {
  fetchAppointmentCategories,
  fetchEmployeeFieldValues,
  fetchGovernorates,
  fetchOrgUnits,
} from '../services/lookups';
import { CreateEmployeeModal } from '../components/CreateEmployeeModal';
import type { EmployeeRead } from '../types/employee';
import type {
  AppointmentCategory,
  Governorate,
  LookupLabelItem,
  OrgUnit,
} from '../types/org';

const PAGE_SIZE = 50;

export function EmployeesPage() {
  // القوائم المرجعية
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [categories, setCategories] = useState<AppointmentCategory[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [statusOptions, setStatusOptions] = useState<LookupLabelItem[]>([]);

  // قائمة الموظفين وحالتها
  const [employees, setEmployees] = useState<EmployeeRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // الفلاتر والبحث والترتيب والتصفح
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [govFilter, setGovFilter] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [sortBy, setSortBy] = useState<'id' | 'name'>('id');
  const [onlyPendingCode, setOnlyPendingCode] = useState(false);
  const [page, setPage] = useState(0);

  // النوافذ المنبثقة
  const [createOpen, setCreateOpen] = useState(false);
  const [codeTarget, setCodeTarget] = useState<EmployeeRead | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [assigningCode, setAssigningCode] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Debounce للبحث العربي
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // تحميل القوائم المرجعية مرة واحدة
  useEffect(() => {
    Promise.all([
      fetchGovernorates().catch(() => []),
      fetchAppointmentCategories().catch(() => []),
      fetchOrgUnits().catch(() => []),
      fetchEmployeeFieldValues('employment_status').catch(() => []),
    ]).then(([govs, cats, units, statuses]) => {
      setGovernorates(govs);
      setCategories(cats);
      setOrgUnits(units);
      setStatusOptions(statuses);
    });
  }, []);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchEmployees({
        skip: page * PAGE_SIZE,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        governorate_code: govFilter || undefined,
        org_unit_id: orgFilter ? Number(orgFilter) : undefined,
        permanent_or_contract: typeFilter || undefined,
        employment_status: statusFilter || undefined,
        has_account:
          accountFilter === 'all' ? undefined : accountFilter === 'yes',
        sort_by: sortBy,
      });
      setEmployees(data);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [
    page,
    debouncedSearch,
    govFilter,
    orgFilter,
    typeFilter,
    statusFilter,
    accountFilter,
    sortBy,
  ]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const govMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of governorates) m.set(g.code, g.name_ar);
    return m;
  }, [governorates]);

  const orgMap = useMemo(() => {
    const m = new Map<number, string>();
    for (const u of orgUnits) m.set(u.id, u.name_ar);
    return m;
  }, [orgUnits]);

  const displayedEmployees = useMemo(() => {
    if (!onlyPendingCode) return employees;
    return employees.filter((e) => !e.employee_code);
  }, [employees, onlyPendingCode]);

  const pendingCodeInPage = useMemo(
    () => employees.filter((e) => !e.employee_code).length,
    [employees]
  );

  const openAssignCodeModal = (emp: EmployeeRead) => {
    setCodeTarget(emp);
    setSelectedCategory('');
    setAssignError(null);
  };

  const compatibleCategories = useMemo(() => {
    if (!codeTarget) return categories;
    const filtered = categories.filter(
      (c) => c.employment_type === codeTarget.permanent_or_contract
    );
    return filtered.length > 0 ? filtered : categories;
  }, [categories, codeTarget]);

  const handleAssignCodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!codeTarget || !selectedCategory) return;
    setAssignError(null);
    setAssigningCode(true);
    try {
      const updated = await assignAppointmentCategory(
        codeTarget.id,
        selectedCategory
      );
      setCodeTarget(null);
      setToastMsg(
        `تم توليد الكود الذاتي (${updated.employee_code}) للموظف ${updated.full_name_spaced} بنجاح.`
      );
      setTimeout(() => setToastMsg(null), 5000);
      await loadEmployees();
    } catch (err) {
      setAssignError(extractErrorMessage(err).summary);
    } finally {
      setAssigningCode(false);
    }
  };

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setGovFilter('');
    setOrgFilter('');
    setTypeFilter('');
    setStatusFilter('');
    setAccountFilter('all');
    setOnlyPendingCode(false);
    setPage(0);
  };

  const hasActiveFilters = Boolean(
    searchInput ||
      govFilter ||
      orgFilter ||
      typeFilter ||
      statusFilter ||
      accountFilter !== 'all' ||
      onlyPendingCode
  );

  return (
    <div className="space-y-5">
      {/* الترويسة */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/50 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-[#0B2E25] text-[#CEB682] border border-[#BBA168] flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-[#0B2E25]">
              شؤون الموظفين والبطاقة الذاتية
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              بحث عربي ذكي، فرز أبجدي، إدارة الأكواد الذاتية، ومتابعة ملفات العاملين.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadEmployees}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/60 text-xs font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold shadow-xs cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>إضافة موظف جديد</span>
          </button>
        </div>
      </div>

      {/* رسالة نجاح مؤقتة */}
      {toastMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* شريط التبويب السريع + البحث + الفلاتر */}
      <div className="bg-white rounded-2xl border border-[#BBA168]/40 p-4 shadow-xs space-y-3">
        {/* الصف الأول: البحث والترتيب وتبديل بانتظار الكود */}
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#9E824C] absolute right-3.5 top-2.5" />
            <input
              type="text"
              placeholder="بحث بالاسم العربي (مثال: محمد احمد)، الرقم الوطني، الكود، أو رقم الهاتف..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pr-10 pl-4 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/30 outline-none text-xs font-semibold"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyPendingCode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                onlyPendingCode
                  ? 'bg-amber-100 text-amber-950 border-amber-400'
                  : 'bg-[#FAF7F0] text-[#0B2E25] border-[#BBA168]/50 hover:bg-[#F4EFE2]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#9E824C]" />
              <span>بانتظار توليد الكود</span>
              {pendingCodeInPage > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#0B2E25] text-[#CEB682] text-[10px]">
                  {pendingCodeInPage}
                </span>
              )}
            </button>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/50">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#9E824C]" />
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as 'id' | 'name');
                  setPage(0);
                }}
                className="bg-transparent text-xs font-bold text-[#0B2E25] outline-none cursor-pointer"
              >
                <option value="id">الترتيب: التسلسلي</option>
                <option value="name">الترتيب: أبجدي عربي</option>
              </select>
            </div>
          </div>
        </div>

        {/* الصف الثاني: الفلاتر المتقدمة */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100">
          <select
            value={govFilter}
            onChange={(e) => {
              setGovFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
          >
            <option value="">كل المحافظات</option>
            {governorates.map((g) => (
              <option key={g.code} value={g.code}>
                {g.name_ar} ({g.code})
              </option>
            ))}
          </select>

          <select
            value={orgFilter}
            onChange={(e) => {
              setOrgFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
          >
            <option value="">كل الوحدات التنظيمية</option>
            {orgUnits.map((u) => (
              <option key={u.id} value={u.id}>
                [{u.code}] {u.name_ar}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
          >
            <option value="">مثبت ومتعاقد</option>
            <option value="مثبت">مثبت فقط</option>
            <option value="متعاقد">متعاقد فقط</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
          >
            <option value="">كل الأوضاع الوظيفية</option>
            {statusOptions.map((st) => (
              <option key={st.code} value={st.code}>
                {st.label_ar}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              value={accountFilter}
              onChange={(e) => {
                setAccountFilter(e.target.value as 'all' | 'yes' | 'no');
                setPage(0);
              }}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
            >
              <option value="all">حالة الحساب: الكل</option>
              <option value="yes">لديه حساب دخول</option>
              <option value="no">بدون حساب دخول</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                title="مسح جميع الفلاتر"
                className="p-2 rounded-xl bg-slate-100 hover:bg-red-50 hover:text-red-700 text-slate-600 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* جدول الموظفين */}
      <div className="bg-white rounded-2xl border border-[#BBA168]/40 overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-12 text-center space-y-2">
            <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin mx-auto" />
            <p className="text-xs font-bold text-slate-500">جاري تحميل سجلات الموظفين...</p>
          </div>
        ) : displayedEmployees.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Filter className="w-9 h-9 text-[#BBA168] mx-auto" />
            <p className="text-sm font-bold text-[#0B2E25]">لا توجد سجلات مطابقة</p>
            <p className="text-xs text-slate-500">
              {hasActiveFilters
                ? 'جرّب تعديل كلمات البحث أو مسح الفلاتر المطبقة.'
                : 'ابدأ بإضافة أول موظف أو استيراد جدول من شاشة Excel.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-[#0B2E25] text-[#CEB682]">
                <tr>
                  <th className="px-4 py-3 font-bold">الكود الذاتي</th>
                  <th className="px-4 py-3 font-bold">الاسم الثلاثي</th>
                  <th className="px-4 py-3 font-bold">الرقم الوطني / الهاتف</th>
                  <th className="px-4 py-3 font-bold">المحافظة والوحدة</th>
                  <th className="px-4 py-3 font-bold">المسمى والصفة</th>
                  <th className="px-4 py-3 font-bold">الوضع الوظيفي</th>
                  <th className="px-4 py-3 font-bold text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#FAF7F0]/70 transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap">
                      {emp.employee_code ? (
                        <div className="space-y-0.5">
                          <span
                            dir="ltr"
                            className="inline-block font-mono font-extrabold text-xs px-2 py-0.5 rounded bg-[#0B2E25] text-[#CEB682] border border-[#BBA168]"
                          >
                            {emp.employee_code}
                          </span>
                          <div className="text-[10px] text-slate-400 font-mono" dir="ltr">
                            #{emp.formatted_serial}
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openAssignCodeModal(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[11px] cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 text-amber-600" />
                          <span>توليد الكود</span>
                        </button>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <Link
                        to={`/employees/${emp.id}`}
                        className="font-bold text-[#0B2E25] hover:text-[#9E824C] transition-colors block"
                      >
                        {emp.full_name_spaced}
                      </Link>
                      {emp.biometric_code && (
                        <span className="text-[10px] text-slate-500">
                          بصمة: <span className="font-mono">{emp.biometric_code}</span>
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-700" dir="ltr">
                        {emp.phone_number}
                      </div>
                      {emp.national_id && (
                        <div className="text-[11px] font-mono text-slate-400" dir="ltr">
                          {emp.national_id}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <span className="font-bold text-[#0B2E25] block">
                        {govMap.get(emp.governorate_code) || emp.governorate_code}
                      </span>
                      <span className="text-[11px] text-slate-500 line-clamp-1">
                        {emp.org_unit_id ? orgMap.get(emp.org_unit_id) || `#${emp.org_unit_id}` : '—'}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-800 block">
                        {emp.job_title_name || '—'}
                      </span>
                      <span
                        className={`inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          emp.permanent_or_contract === 'مثبت'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-blue-50 text-blue-800 border-blue-200'
                        }`}
                      >
                        {emp.permanent_or_contract}
                        {emp.appointment_category_code
                          ? ` • ${emp.appointment_category_code}`
                          : ''}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                          emp.termination_date
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-[#FAF7F0] text-[#0B2E25] border border-[#BBA168]/40'
                        }`}
                      >
                        {emp.employment_status || (emp.termination_date ? 'منتهي الخدمة' : 'فعّال')}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <Link
                        to={`/employees/${emp.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#0B2E25] text-[#0B2E25] hover:text-[#CEB682] border border-[#BBA168]/60 font-bold transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>البطاقة</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* شريط التصفح (Pagination) */}
        <div className="px-4 py-3 bg-[#FAF7F0]/70 border-t border-[#BBA168]/30 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-600">
            الصفحة <strong className="text-[#0B2E25]">{page + 1}</strong> — يعرض{' '}
            <strong className="text-[#0B2E25]">{displayedEmployees.length}</strong> سجل
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-[#0B2E25] font-bold disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
              <span>السابق</span>
            </button>
            <button
              type="button"
              disabled={employees.length < PAGE_SIZE || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-[#0B2E25] font-bold disabled:opacity-40 cursor-pointer"
            >
              <span>التالي</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* نافذة إضافة موظف جديد */}
      <CreateEmployeeModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          loadEmployees();
        }}
        governorates={governorates}
        categories={categories}
        orgUnits={orgUnits}
      />

      {/* نافذة تحديد فئة التعيين وتوليد الكود الذاتي الدائم */}
      {codeTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-md shadow-2xl overflow-hidden">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4" />
                <h3 className="font-bold text-sm">إكمال فئة التعيين وتوليد الكود الذاتي</h3>
              </div>
              <button
                type="button"
                onClick={() => setCodeTarget(null)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAssignCodeSubmit} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40 text-xs space-y-1">
                <p className="font-bold text-[#0B2E25]">{codeTarget.full_name_spaced}</p>
                <p className="text-slate-600">
                  المحافظة: <strong>{govMap.get(codeTarget.governorate_code) || codeTarget.governorate_code}</strong> •
                  الصفة: <strong>{codeTarget.permanent_or_contract}</strong> •
                  التسلسلي: <strong className="font-mono" dir="ltr">#{codeTarget.formatted_serial}</strong>
                </p>
              </div>

              {assignError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {assignError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                  اختر فئة التعيين المعتمدة *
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
                    الكود الدائم الذي سيُثبت للموظف:{' '}
                    <span className="font-mono text-[#0B2E25]" dir="ltr">
                      {codeTarget.governorate_code}-{selectedCategory}-{codeTarget.formatted_serial}
                    </span>
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCodeTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={assigningCode || !selectedCategory}
                  className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {assigningCode ? 'جاري التوليد...' : 'تثبيت وتوليد الكود'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}