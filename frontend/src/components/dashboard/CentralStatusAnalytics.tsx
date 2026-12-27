import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  History,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { api, extractErrorMessage } from '../../lib/api';
import { fetchGovernorates, fetchOrgUnits } from '../../services/lookups';
import type {
  DashboardSummary,
  StatusTrackingSummary,
} from '../../types/dashboard';
import type { Governorate, OrgUnit } from '../../types/org';

function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CentralStatusAnalytics({
  summary,
}: {
  summary: DashboardSummary;
}) {
  const todayStr = useMemo(() => fmtDate(new Date()), []);
  const thirtyDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return fmtDate(d);
  }, []);

  const [dateFrom, setDateFrom] = useState(thirtyDaysAgoStr);
  const [dateTo, setDateTo] = useState(todayStr);
  const [govFilter, setGovFilter] = useState('');
  const [orgUnitFilter, setOrgUnitFilter] = useState('');
  const [fieldFilter, setFieldFilter] = useState('');
  const [statusValFilter, setStatusValFilter] = useState('');

  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [tracking, setTracking] = useState<StatusTrackingSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchGovernorates().then(setGovernorates).catch(() => {});
    fetchOrgUnits().then(setOrgUnits).catch(() => {});
  }, []);

  const loadTracking = useCallback(async () => {
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError('تاريخ البداية يجب أن يسبق أو يساوي تاريخ النهاية.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string | number> = {
        date_from: dateFrom,
        date_to: dateTo,
        limit: 200,
      };
      if (govFilter) params.governorate_code = govFilter;
      if (orgUnitFilter) params.org_unit_id = Number(orgUnitFilter);
      if (fieldFilter) params.field_name = fieldFilter;
      if (statusValFilter) params.status_value = statusValFilter;

      const res = await api.get<StatusTrackingSummary>(
        '/dashboard/status-tracking',
        { params }
      );
      setTracking(res.data);
    } catch (err) {
      setError(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, govFilter, orgUnitFilter, fieldFilter, statusValFilter]);

  useEffect(() => {
    loadTracking();
  }, [loadTracking]);

  const setQuickRange = (days: number | 'year') => {
    const end = new Date();
    const start =
      days === 'year'
        ? new Date(end.getFullYear(), 0, 1)
        : new Date(end.getTime() - days * 86400000);
    setDateFrom(fmtDate(start));
    setDateTo(fmtDate(end));
  };

  const statuses = summary.by_employment_status ?? [];
  const types = summary.by_employment_type ?? [];
  const govRows = summary.by_governorate_status ?? [];

  // جميع الحالات الوظيفية الظاهرة فعلياً لاستخدامها كأعمدة في جدول المقارنة
  const statusColumns = useMemo(
    () => statuses.map((s) => s.label_ar),
    [statuses]
  );

  return (
    <div className="space-y-6">
      {/* ===== 1. التوزيع الشامل لحالات الموظفين ونوع التعيين ===== */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/50 p-5 shadow-xs space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-3">
          <h3 className="font-extrabold text-sm text-[#0B2E25] flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#9E824C]" />
            <span>تفصيل حالات الموظفين ونوع التعيين (المركزية والفرعيات)</span>
          </h3>
          <span className="text-[11px] font-bold text-slate-500">
            الإجمالي: {summary.workforce.total_employees} موظف
          </span>
        </div>

        {/* نوع التعيين (مثبت / متعاقد / غيرها) */}
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-600">حسب نوع التعيين:</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {types.map((t) => (
              <div
                key={t.code}
                className="p-3 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40 text-center"
              >
                <p className="text-[11px] font-bold text-slate-600 truncate">
                  {t.label_ar}
                </p>
                <p className="text-xl font-extrabold text-[#0B2E25] mt-1">
                  {t.count}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* كل الحالات الوظيفية (على رأس عمله، استقالة، إنهاء عقد، نقل...) */}
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-600">
            حسب الحالة الوظيفية (جميع الحالات المسجّلة):
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {statuses.map((s) => {
              const isAlert =
                s.label_ar.includes('استقال') ||
                s.label_ar.includes('إنهاء') ||
                s.label_ar.includes('انهاء') ||
                s.label_ar.includes('فصل') ||
                s.label_ar.includes('منتهي');
              return (
                <div
                  key={s.code}
                  className={`p-3 rounded-xl border text-center ${
                    isAlert
                      ? 'bg-red-50/70 border-red-200'
                      : 'bg-emerald-50/50 border-emerald-200/70'
                  }`}
                >
                  <p
                    className={`text-[11px] font-bold truncate ${
                      isAlert ? 'text-red-900' : 'text-[#0B2E25]'
                    }`}
                    title={s.label_ar}
                  >
                    {s.label_ar}
                  </p>
                  <p
                    className={`text-xl font-extrabold mt-1 ${
                      isAlert ? 'text-red-700' : 'text-[#0B2E25]'
                    }`}
                  >
                    {s.count}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* جدول مقارنة المركزية والفرعيات */}
        {govRows.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#9E824C]" />
              <span>التوزيع التفصيلي بين المركزية والفرعيات (المحافظات):</span>
            </p>
            <div className="overflow-x-auto rounded-xl border border-[#BBA168]/40">
              <table className="w-full text-xs text-right bg-white">
                <thead className="bg-[#0B2E25] text-[#CEB682]">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">الجهة / المحافظة</th>
                    <th className="px-3 py-2.5 font-bold text-center">الإجمالي</th>
                    <th className="px-3 py-2.5 font-bold text-center">مثبت</th>
                    <th className="px-3 py-2.5 font-bold text-center">متعاقد</th>
                    <th className="px-3 py-2.5 font-bold text-center">فعّال</th>
                    <th className="px-3 py-2.5 font-bold text-center">منتهي خدمة</th>
                    {statusColumns.map((col) => (
                      <th
                        key={col}
                        className="px-3 py-2.5 font-bold text-center whitespace-nowrap"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {govRows.map((row, idx) => (
                    <tr
                      key={row.governorate_code}
                      className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF7F0]'}
                    >
                      <td className="px-3 py-2 font-bold text-[#0B2E25] whitespace-nowrap">
                        {row.governorate_name_ar}
                      </td>
                      <td className="px-3 py-2 text-center font-extrabold text-[#0B2E25]">
                        {row.total}
                      </td>
                      <td className="px-3 py-2 text-center font-bold text-emerald-700">
                        {row.permanent}
                      </td>
                      <td className="px-3 py-2 text-center font-bold text-blue-700">
                        {row.contract}
                      </td>
                      <td className="px-3 py-2 text-center">{row.active}</td>
                      <td className="px-3 py-2 text-center font-bold text-red-700">
                        {row.terminated}
                      </td>
                      {statusColumns.map((col) => (
                        <td key={col} className="px-3 py-2 text-center text-slate-700">
                          {row.status_counts[col] ?? 0}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ===== 2. متتبع تغيّرات حالة الموظفين خلال مدة زمنية ===== */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/50 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-extrabold text-sm text-[#0B2E25] flex items-center gap-2">
              <History className="w-4 h-4 text-[#9E824C]" />
              <span>تتبع تغيّرات حالة الموظفين خلال فترة زمنية (المركزية والفرعيات)</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              رصد كل التعديلات على الحالة الوظيفية، التثبيت والتعاقد، إنهاء الخدمة، والتنقلات خلال المدة المحددة.
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setQuickRange(7)}
              className="px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#EFE7D5] border border-[#BBA168]/50 text-[11px] font-bold text-[#0B2E25] cursor-pointer"
            >
              آخر 7 أيام
            </button>
            <button
              type="button"
              onClick={() => setQuickRange(30)}
              className="px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#EFE7D5] border border-[#BBA168]/50 text-[11px] font-bold text-[#0B2E25] cursor-pointer"
            >
              آخر 30 يوماً
            </button>
            <button
              type="button"
              onClick={() => setQuickRange('year')}
              className="px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#EFE7D5] border border-[#BBA168]/50 text-[11px] font-bold text-[#0B2E25] cursor-pointer"
            >
              السنة الحالية
            </button>
          </div>
        </div>

        {/* شريط الفلاتر */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 bg-[#FAF7F0] p-3 rounded-xl border border-[#BBA168]/40">
          <div>
            <label className="block text-[11px] font-bold mb-1 text-[#0B2E25]">
              من تاريخ
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1 text-[#0B2E25]">
              إلى تاريخ
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1 text-[#0B2E25]">
              الجهة / المحافظة
            </label>
            <select
              value={govFilter}
              onChange={(e) => setGovFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
            >
              <option value="">المركزية وكل الفرعيات</option>
              {governorates.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.name_ar}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1 text-[#0B2E25]">
              الوحدة التنظيمية
            </label>
            <select
              value={orgUnitFilter}
              onChange={(e) => setOrgUnitFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
            >
              <option value="">كل الوحدات</option>
              {orgUnits.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name_ar}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1 text-[#0B2E25]">
              نوع التغيير
            </label>
            <select
              value={fieldFilter}
              onChange={(e) => setFieldFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
            >
              <option value="">كل الحركات</option>
              <option value="employment_status">الحالة الوظيفية</option>
              <option value="permanent_or_contract">التثبيت / التعاقد</option>
              <option value="termination_date">تاريخ إنهاء الخدمة</option>
              <option value="governorate_code">النقل بين الجهات</option>
              <option value="org_unit_id">النقل بين الوحدات</option>
              <option value="__created__">إضافة / تعيين جديد</option>
            </select>
          </div>

          <div className="flex items-end gap-1.5">
            <select
              value={statusValFilter}
              onChange={(e) => setStatusValFilter(e.target.value)}
              className="flex-1 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
              title="فلترة حسب القيمة الجديدة"
            >
              <option value="">كل القيم</option>
              {statuses.map((s) => (
                <option key={s.code} value={s.label_ar}>
                  {s.label_ar}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadTracking}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer disabled:opacity-50"
              title="تحديث النتائج"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {tracking && (
          <>
            {/* ملخص حركات الفترة */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40">
                <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                  <Activity className="w-3.5 h-3.5 text-[#9E824C]" />
                  إجمالي التغيّرات المسجّلة
                </p>
                <p className="text-xl font-extrabold text-[#0B2E25] mt-1">
                  {tracking.total_changes}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-red-50/70 border border-red-200">
                <p className="text-[11px] font-bold text-red-800 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  إنهاء خدمة بتاريخ فعلي
                </p>
                <p className="text-xl font-extrabold text-red-700 mt-1">
                  {tracking.terminations_by_date_count}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white border border-[#BBA168]/40 col-span-2">
                <p className="text-[11px] font-bold text-slate-500 mb-1.5">
                  ملخص التحوّلات خلال الفترة:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {tracking.by_field.length === 0 ? (
                    <span className="text-xs text-slate-400">
                      لا توجد تغيّرات مسجّلة في هذه المدة.
                    </span>
                  ) : (
                    tracking.by_field.map((f) => (
                      <span
                        key={f.code}
                        className="px-2 py-0.5 rounded-full bg-[#FAF7F0] border border-[#BBA168]/50 text-[11px] font-bold text-[#0B2E25]"
                      >
                        {f.label_ar}: {f.count}
                      </span>
                    ))
                  )}
                  {tracking.by_new_status.map((st) => (
                    <span
                      key={st.code}
                      className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-800"
                    >
                      ← {st.label_ar}: {st.count}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* ملخص الحركات حسب الجهة / الفرعية خلال الفترة */}
            {tracking.by_governorate.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-[#BBA168]/30">
                <table className="w-full text-xs text-right bg-white">
                  <thead className="bg-[#FAF7F0] text-[#0B2E25] border-b border-[#BBA168]/40">
                    <tr>
                      <th className="px-3 py-2 font-bold">الجهة / الفرعية</th>
                      <th className="px-3 py-2 font-bold text-center">إجمالي الحركات</th>
                      <th className="px-3 py-2 font-bold text-center">تغيير حالة</th>
                      <th className="px-3 py-2 font-bold text-center">تثبيت/تعاقد</th>
                      <th className="px-3 py-2 font-bold text-center">إنهاء خدمة</th>
                      <th className="px-3 py-2 font-bold text-center">تنقلات</th>
                      <th className="px-3 py-2 font-bold text-center">تعيين جديد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tracking.by_governorate.map((g) => (
                      <tr
                        key={g.governorate_code}
                        className="border-t border-slate-100"
                      >
                        <td className="px-3 py-1.5 font-bold text-[#0B2E25]">
                          {g.governorate_name_ar}
                        </td>
                        <td className="px-3 py-1.5 text-center font-extrabold">
                          {g.total_changes}
                        </td>
                        <td className="px-3 py-1.5 text-center">{g.status_changes}</td>
                        <td className="px-3 py-1.5 text-center">{g.contract_changes}</td>
                        <td className="px-3 py-1.5 text-center text-red-700 font-bold">
                          {g.terminations}
                        </td>
                        <td className="px-3 py-1.5 text-center">{g.transfers}</td>
                        <td className="px-3 py-1.5 text-center text-emerald-700 font-bold">
                          {g.new_hires}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* جدول سجل التتبع التفصيلي */}
            {tracking.events.length === 0 ? (
              <div className="bg-[#FAF7F0] border border-[#BBA168]/30 rounded-xl p-6 text-center text-xs text-slate-500">
                لا توجد حركات تغيير حالة مطابقة للفترة والفلاتر المحددة.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#BBA168]/40 max-h-[420px]">
                <table className="w-full text-xs text-right bg-white">
                  <thead className="bg-[#0B2E25] text-[#CEB682] sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5 font-bold">التاريخ والوقت</th>
                      <th className="px-3 py-2.5 font-bold">الموظف</th>
                      <th className="px-3 py-2.5 font-bold">الجهة / الوحدة</th>
                      <th className="px-3 py-2.5 font-bold">نوع الحركة</th>
                      <th className="px-3 py-2.5 font-bold">التغيير (من ← إلى)</th>
                      <th className="px-3 py-2.5 font-bold">السبب</th>
                      <th className="px-3 py-2.5 font-bold">المنفّذ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tracking.events.map((ev, idx) => (
                      <tr
                        key={ev.log_id}
                        className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF7F0]'}
                      >
                        <td className="px-3 py-2 whitespace-nowrap text-[11px] text-slate-600">
                          {new Date(ev.changed_at).toLocaleString('ar')}
                        </td>
                        <td className="px-3 py-2">
                          <Link
                            to={`/employees/${ev.employee_id}`}
                            className="font-bold text-[#0B2E25] hover:underline"
                          >
                            {ev.employee_name}
                          </Link>
                          {ev.employee_code && (
                            <span className="block text-[10px] text-slate-500 font-mono">
                              {ev.employee_code}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span className="font-semibold text-[#0B2E25]">
                            {ev.governorate_name_ar}
                          </span>
                          {ev.org_unit_name_ar && (
                            <span className="block text-[10px] text-slate-500">
                              {ev.org_unit_name_ar}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[10px] font-bold whitespace-nowrap">
                            {ev.field_label_ar}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-slate-500">
                              {ev.old_value || '—'}
                            </span>
                            <ArrowLeft className="w-3 h-3 text-[#9E824C] shrink-0" />
                            <span className="font-bold text-[#0B2E25]">
                              {ev.new_value || '—'}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-slate-600 max-w-[180px] truncate" title={ev.change_reason || ''}>
                          {ev.change_reason || '—'}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-500" dir="ltr">
                          {ev.changed_by_phone || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}