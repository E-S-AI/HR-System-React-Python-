import { useEffect, useState, type FormEvent } from 'react';
import {
  Download,
  Filter,
  Columns3,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import {
  fetchAppointmentCategories,
  fetchEmployeeFieldValues,
  fetchGovernorates,
  fetchOrgUnits,
} from '../../services/lookups';
import {
  exportEmployeesFile,
  extractBlobError,
  fetchExportColumns,
} from '../../services/importsExports';
import type {
  AppointmentCategory,
  Governorate,
  LookupLabelItem,
  OrgUnit,
} from '../../types/org';
import type {
  CsvDelimiter,
  EmployeeExportFilters,
  ExportColumnRead,
  ExportFormat,
} from '../../types/importsExports';

export function ExportTab() {
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [categories, setCategories] = useState<AppointmentCategory[]>([]);
  const [statusOptions, setStatusOptions] = useState<LookupLabelItem[]>([]);
  const [columns, setColumns] = useState<ExportColumnRead[]>([]);
  const [selectedCols, setSelectedCols] = useState<Set<string>>(new Set());

  // الفلاتر
  const [search, setSearch] = useState('');
  const [govCode, setGovCode] = useState('');
  const [orgUnitId, setOrgUnitId] = useState('');
  const [includeSubUnits, setIncludeSubUnits] = useState(true);
  const [permOrContract, setPermOrContract] = useState('');
  const [categoryCode, setCategoryCode] = useState('');
  const [empStatus, setEmpStatus] = useState('');
  const [hasAccount, setHasAccount] = useState<'all' | 'yes' | 'no'>('all');
  const [startFrom, setStartFrom] = useState('');
  const [startTo, setStartTo] = useState('');

  // صيغة الملف
  const [fileFormat, setFileFormat] = useState<ExportFormat>('xlsx');
  const [delimiter, setDelimiter] = useState<CsvDelimiter>(',');

  const [loadingInit, setLoadingInit] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetchGovernorates().catch(() => []),
      fetchOrgUnits().catch(() => []),
      fetchAppointmentCategories().catch(() => []),
      fetchEmployeeFieldValues('employment_status').catch(() => []),
      fetchExportColumns().catch(() => []),
    ]).then(([govs, units, cats, statuses, cols]) => {
      setGovernorates(govs);
      setOrgUnits(units);
      setCategories(cats);
      setStatusOptions(statuses);
      setColumns(cols);
      const defaults = new Set(cols.filter((c) => c.default).map((c) => c.key));
      setSelectedCols(defaults);
      setLoadingInit(false);
    });
  }, []);

  const toggleColumn = (key: string) => {
    setSelectedCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectDefaultColumns = () =>
    setSelectedCols(new Set(columns.filter((c) => c.default).map((c) => c.key)));

  const selectAllColumns = () =>
    setSelectedCols(new Set(columns.map((c) => c.key)));

  const clearColumns = () => setSelectedCols(new Set());

  const resetFilters = () => {
    setSearch('');
    setGovCode('');
    setOrgUnitId('');
    setIncludeSubUnits(true);
    setPermOrContract('');
    setCategoryCode('');
    setEmpStatus('');
    setHasAccount('all');
    setStartFrom('');
    setStartTo('');
  };

  const handleExport = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (selectedCols.size === 0) {
      setErrorMsg('يرجى تحديد عمود واحد على الأقل للتصدير');
      return;
    }

    const filters: EmployeeExportFilters = {
      include_sub_units: includeSubUnits,
    };
    if (search.trim()) filters.search = search.trim();
    if (govCode) filters.governorate_code = govCode;
    if (orgUnitId) filters.org_unit_id = Number(orgUnitId);
    if (permOrContract) filters.permanent_or_contract = permOrContract;
    if (categoryCode) filters.appointment_category_code = categoryCode;
    if (empStatus) filters.employment_status = empStatus;
    if (hasAccount !== 'all') filters.has_account = hasAccount === 'yes';
    if (startFrom) filters.state_start_from = startFrom;
    if (startTo) filters.state_start_to = startTo;

    // الحفاظ على ترتيب الأعمدة الرسمي من الباك إند
    const orderedCols = columns
      .filter((c) => selectedCols.has(c.key))
      .map((c) => c.key);

    setExporting(true);
    try {
      await exportEmployeesFile({
        filters,
        columns: orderedCols,
        file_format: fileFormat,
        delimiter,
      });
      setSuccessMsg(
        `تم توليد وتنزيل الملف (${fileFormat.toUpperCase()}) بنجاح متضمناً ${orderedCols.length} عموداً.`
      );
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    } finally {
      setExporting(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white';

  return (
    <form onSubmit={handleExport} className="space-y-6">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* القسم 1: فلاتر البيانات المصدّرة */}
      <div className="p-5 rounded-2xl bg-white border border-[#BBA168]/40 space-y-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-[#BBA168]/30 pb-2">
          <h3 className="text-xs font-extrabold text-[#9E824C] flex items-center gap-1.5">
            <Filter className="w-4 h-4" />
            <span>1. تصفية السجلات المطلوب تصديرها (اتركها فارغة لتصدير كامل النطاق)</span>
          </h3>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#0B2E25] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>تصفير الفلاتر</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">
              بحث بالاسم أو الكود أو الرقم الوطني
            </label>
            <input
              type="text"
              placeholder="اختياري..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">
              المحافظة
            </label>
            <select
              value={govCode}
              onChange={(e) => setGovCode(e.target.value)}
              className={inputClass}
            >
              <option value="">كل المحافظات</option>
              {governorates.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.name_ar} ({g.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">
              الصفة الوظيفية
            </label>
            <select
              value={permOrContract}
              onChange={(e) => setPermOrContract(e.target.value)}
              className={inputClass}
            >
              <option value="">مثبت ومتعاقد</option>
              <option value="مثبت">مثبت فقط</option>
              <option value="متعاقد">متعاقد فقط</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">
              الوحدة التنظيمية
            </label>
            <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
              <select
                value={orgUnitId}
                onChange={(e) => setOrgUnitId(e.target.value)}
                className={`${inputClass} flex-1`}
              >
                <option value="">كل الوحدات</option>
                {orgUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {'— '.repeat(u.level_number - 1)}[{u.code}] {u.name_ar}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0B2E25] whitespace-nowrap cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSubUnits}
                  onChange={(e) => setIncludeSubUnits(e.target.checked)}
                  className="w-4 h-4 accent-[#0B2E25]"
                />
                <span>تضمين الفروع التابعة</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">
              فئة التعيين
            </label>
            <select
              value={categoryCode}
              onChange={(e) => setCategoryCode(e.target.value)}
              className={inputClass}
            >
              <option value="">كل الفئات</option>
              {categories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.label_ar}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">
              الوضع الوظيفي
            </label>
            <select
              value={empStatus}
              onChange={(e) => setEmpStatus(e.target.value)}
              className={inputClass}
            >
              <option value="">كل الأوضاع</option>
              {statusOptions.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.label_ar}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">
              حالة حساب البوابة
            </label>
            <select
              value={hasAccount}
              onChange={(e) =>
                setHasAccount(e.target.value as 'all' | 'yes' | 'no')
              }
              className={inputClass}
            >
              <option value="all">الكل</option>
              <option value="yes">لديه حساب دخول</option>
              <option value="no">بدون حساب دخول</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">
              المباشرة بالدولة (من تاريخ)
            </label>
            <input
              type="date"
              value={startFrom}
              onChange={(e) => setStartFrom(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">
              المباشرة بالدولة (إلى تاريخ)
            </label>
            <input
              type="date"
              value={startTo}
              onChange={(e) => setStartTo(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </div>

      {/* القسم 2: اختيار الأعمدة */}
      <div className="p-5 rounded-2xl bg-white border border-[#BBA168]/40 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#BBA168]/30 pb-2">
          <h3 className="text-xs font-extrabold text-[#9E824C] flex items-center gap-1.5">
            <Columns3 className="w-4 h-4" />
            <span>
              2. الأعمدة المطلوب تضمينها في الملف ({selectedCols.size} من أصل{' '}
              {columns.length})
            </span>
          </h3>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={selectDefaultColumns}
              className="px-2.5 py-1 rounded-lg bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/50 text-[11px] font-bold cursor-pointer"
            >
              الأعمدة الافتراضية
            </button>
            <button
              type="button"
              onClick={selectAllColumns}
              className="px-2.5 py-1 rounded-lg bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/50 text-[11px] font-bold cursor-pointer"
            >
              تحديد الكل
            </button>
            <button
              type="button"
              onClick={clearColumns}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
            >
              إلغاء التحديد
            </button>
          </div>
        </div>

        {loadingInit ? (
          <p className="text-xs text-slate-500 font-semibold text-center py-4">
            جاري تحميل قائمة الأعمدة...
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 max-h-72 overflow-y-auto p-1">
            {columns.map((col) => {
              const checked = selectedCols.has(col.key);
              return (
                <label
                  key={col.key}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    checked
                      ? 'bg-[#FAF7F0] border-[#BBA168] text-[#0B2E25]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleColumn(col.key)}
                    className="w-3.5 h-3.5 accent-[#0B2E25] shrink-0"
                  />
                  <span className="truncate">{col.label}</span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* القسم 3: صيغة الملف وزر التنزيل */}
      <div className="p-4 rounded-2xl bg-[#FAF7F0] border-2 border-[#BBA168]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold text-[#0B2E25]">صيغة الملف:</span>
            <div className="inline-flex rounded-xl bg-white p-0.5 border border-[#BBA168]/50">
              <button
                type="button"
                onClick={() => setFileFormat('xlsx')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  fileFormat === 'xlsx'
                    ? 'bg-[#0B2E25] text-[#CEB682]'
                    : 'text-[#0B2E25]/70'
                }`}
              >
                Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => setFileFormat('csv')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  fileFormat === 'csv'
                    ? 'bg-[#0B2E25] text-[#CEB682]'
                    : 'text-[#0B2E25]/70'
                }`}
              >
                CSV (.csv)
              </button>
            </div>
          </div>

          {fileFormat === 'csv' && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#0B2E25]">الفاصل:</span>
              <select
                value={delimiter}
                onChange={(e) => setDelimiter(e.target.value as CsvDelimiter)}
                className="px-3 py-1.5 rounded-xl border border-[#BBA168]/60 bg-white text-xs font-bold"
              >
                <option value=",">فاصلة (,)</option>
                <option value=";">فاصلة منقوطة (;)</option>
                <option value={'\t'}>جدولة (Tab)</option>
              </select>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={exporting || selectedCols.size === 0}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{exporting ? 'جاري تجهيز الملف...' : 'تصدير وتنزيل الملف'}</span>
        </button>
      </div>
    </form>
  );
}