import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  FileClock,
  AlertTriangle,
  Fingerprint,
  Briefcase,
  RefreshCw,
  FileSpreadsheet,
  CalendarPlus,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { api, extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { DashboardSummary } from '../types/dashboard';
import { CentralStatusAnalytics } from '../components/dashboard/CentralStatusAnalytics';

export function DashboardPage() {
  const { user, hasRole } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<DashboardSummary>('/dashboard/summary');
      setSummary(res.data);
    } catch (err) {
      setError(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const isHrOrAdmin = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR', 'DIRECTORATE_HR');
  const isBranchOnly = !hasRole('CENTRAL_ADMIN', 'CENTRAL_HR') && hasRole('DIRECTORATE_HR');
  const noPunchCount =
    summary?.alerts.no_punch_72h_count ?? summary?.alerts.no_punch_72h?.length ?? 0;
  const noPunchList = summary?.alerts.no_punch_72h ?? [];
  const accountCoverage =
    summary && summary.workforce.total_employees > 0
      ? Math.round(
          (summary.workforce.with_account_count / summary.workforce.total_employees) * 100
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Welcome header */}
      <div className="bg-gradient-to-l from-[#0B2E25] to-[#114235] rounded-2xl p-6 text-white border-2 border-[#BBA168] shadow-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="inline-block text-xs font-bold text-[#CEB682] mb-1">
            {isBranchOnly
              ? 'منصة الموارد البشرية — نطاق الفرعية'
              : 'منصة الإدارة المركزية للموارد البشرية'}
          </span>
          <h2 className="text-xl sm:text-2xl font-bold">
            مرحباً بك، {user?.full_name || user?.phone_number}
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            متابعة حية لسجلات العاملين، الإجازات الورقية، أرصدة الدقائق، وأجهزة البصمة.
          </p>
        </div>

        <button
          onClick={fetchDashboard}
          disabled={loading}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#BBA168] hover:bg-[#CEB682] text-[#061F18] font-bold text-xs transition-all cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث المؤشرات</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center justify-between">
          <span>تنبيه جلب المؤشرات: {error}</span>
          <button onClick={fetchDashboard} className="underline font-bold cursor-pointer">
            إعادة المحاولة
          </button>
        </div>
      )}

      {loading && !summary ? (
        <div className="bg-white rounded-2xl border border-[#BBA168]/40 p-12 text-center space-y-2">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-500">جاري تحميل لوحة القيادة...</p>
        </div>
      ) : summary ? (
        <>
          {/* Workforce KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/50 shadow-xs">
              <p className="text-xs font-bold text-slate-500">إجمالي العاملين</p>
              <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
                {summary.workforce.total_employees}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {summary.workforce.active_employees} فعّال •{' '}
                {summary.workforce.terminated_employees} منتهي
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/50 shadow-xs">
              <p className="text-xs font-bold text-slate-500">التثبيت والتعاقد</p>
              <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
                {summary.workforce.permanent_count}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {summary.workforce.contract_count} متعاقد
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/50 shadow-xs">
              <p className="text-xs font-bold text-slate-500">الأكواد والبصمة</p>
              <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
                {summary.workforce.missing_code_count +
                  summary.workforce.missing_biometric_count}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {summary.workforce.missing_code_count} بدون كود
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/50 shadow-xs">
              <p className="text-xs font-bold text-slate-500">حسابات البوابة</p>
              <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
                {summary.workforce.with_account_count}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">{accountCoverage}% تغطية</p>
            </div>
          </div>

          {/* Leave KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/50 shadow-xs">
              <p className="text-xs font-bold text-slate-500">بانتظار اعتماد HR</p>
              <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
                {summary.leaves.pending_hr_approval}
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/50 shadow-xs">
              <p className="text-xs font-bold text-slate-500">بانتظار الورقة</p>
              <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
                {summary.leaves.awaiting_paper}
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/50 shadow-xs">
              <p className="text-xs font-bold text-slate-500">منتهية خلال 12 ساعة</p>
              <p className="text-2xl font-extrabold text-red-600 mt-1">
                {summary.leaves.expiring_within_12h}
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/50 shadow-xs">
              <p className="text-xs font-bold text-slate-500">في إجازة اليوم</p>
              <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
                {summary.leaves.on_leave_today}
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/50 shadow-xs">
              <p className="text-xs font-bold text-slate-500">في مهمة اليوم</p>
              <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
                {summary.leaves.on_mission_today}
              </p>
            </div>
          </div>

          {/* Status Analytics (ضمن نطاق الصلاحية تلقائياً من السيرفر) */}
          {isHrOrAdmin && <CentralStatusAnalytics summary={summary} />}

          {/* Alerts and Quick Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Alerts */}
            <div className="bg-white rounded-2xl border border-[#BBA168]/50 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-bold text-sm text-[#0B2E25] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#9E824C]" />
                  <span>التنبيهات والمتابعات العاجلة</span>
                </h3>
              </div>

              <div className="space-y-2.5 text-xs">
                {noPunchCount > 0 && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-red-900 flex items-center gap-1.5">
                        <Fingerprint className="w-4 h-4 text-red-700 shrink-0" />
                        <span>
                          {noPunchCount} موظف بدون بصمة خلال آخر 72 ساعة (دون تبرير)
                        </span>
                      </span>
                      <Link
                        to="/attendance?tab=alerts"
                        className="text-red-800 hover:text-red-950 font-extrabold underline shrink-0"
                      >
                        عرض القائمة
                      </Link>
                    </div>
                    {noPunchList.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {noPunchList.slice(0, 5).map((emp) => (
                          <Link
                            key={emp.employee_id}
                            to={`/employees/${emp.employee_id}`}
                            className="px-2 py-0.5 rounded-md bg-white border border-red-200 text-[11px] font-semibold text-red-900 hover:bg-red-100"
                          >
                            {emp.full_name_spaced}
                          </Link>
                        ))}
                        {noPunchCount > 5 && (
                          <span className="text-[11px] font-bold text-red-700 self-center">
                            +{noPunchCount - 5} آخرين
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {summary.alerts.expiring_assignments.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                    <span className="font-semibold text-amber-900">
                      {summary.alerts.expiring_assignments.length} تكليف قارب على الانتهاء
                    </span>
                    <Link
                      to="/employees"
                      className="text-amber-900 underline font-bold"
                    >
                      متابعة
                    </Link>
                  </div>
                )}

                {summary.alerts.locked_users.length > 0 && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between">
                    <span className="font-semibold text-red-900">
                      {summary.alerts.locked_users.length} حساب مقفول مؤقتاً
                    </span>
                    {isHrOrAdmin && (
                      <Link
                        to="/admin-security"
                        className="text-red-900 underline font-bold"
                      >
                        إدارة الحسابات
                      </Link>
                    )}
                  </div>
                )}

                {summary.alerts.expiring_leaves_12h.length > 0 && (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between">
                    <span className="font-semibold text-blue-900">
                      {summary.alerts.expiring_leaves_12h.length} طلب إجازة تنتهي مهلة ورقته خلال 12 ساعة
                    </span>
                    <Link to="/leaves" className="text-blue-900 underline font-bold">
                      مراجعة
                    </Link>
                  </div>
                )}

                {noPunchCount === 0 &&
                  summary.alerts.expiring_assignments.length === 0 &&
                  summary.alerts.locked_users.length === 0 &&
                  summary.alerts.expiring_leaves_12h.length === 0 && (
                    <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-2.5 text-emerald-900 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>جميع السجلات ضمن المهلة المعتمدة ولا توجد تنبيهات عاجلة.</span>
                    </div>
                  )}
              </div>
            </div>

            {/* Quick Actions */}
            <div className="bg-white rounded-2xl border border-[#BBA168]/50 p-5 shadow-xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="font-bold text-sm text-[#0B2E25] flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#9E824C]" />
                  <span>الوصول السريع للعمليات اليومية</span>
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Link
                  to="/leaves"
                  className="p-3.5 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] border border-[#BBA168]/50 flex items-center gap-3 transition-colors"
                >
                  <CalendarPlus className="w-5 h-5 text-[#0B2E25]" />
                  <div>
                    <p className="text-xs font-bold text-[#0B2E25]">طلب إجازة / مهمة</p>
                    <p className="text-[11px] text-slate-500">
                      تقديم أو رفع الورقة الموقعة
                    </p>
                  </div>
                </Link>

                {isHrOrAdmin && (
                  <>
                    <Link
                      to="/employees"
                      className="p-3.5 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] border border-[#BBA168]/50 flex items-center gap-3 transition-colors"
                    >
                      <Users className="w-5 h-5 text-[#0B2E25]" />
                      <div>
                        <p className="text-xs font-bold text-[#0B2E25]">إدارة الموظفين</p>
                        <p className="text-[11px] text-slate-500">
                          بحث عربي ذكي وبطاقة موظف
                        </p>
                      </div>
                    </Link>

                    <Link
                      to="/imports-exports"
                      className="p-3.5 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] border border-[#BBA168]/50 flex items-center gap-3 transition-colors"
                    >
                      <FileSpreadsheet className="w-5 h-5 text-[#0B2E25]" />
                      <div>
                        <p className="text-xs font-bold text-[#0B2E25]">
                          استيراد وتصدير Excel
                        </p>
                        <p className="text-[11px] text-slate-500">
                          معالجة السجلات وتقارير الأخطاء
                        </p>
                      </div>
                    </Link>

                    <Link
                      to="/attendance"
                      className="p-3.5 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] border border-[#BBA168]/50 flex items-center gap-3 transition-colors"
                    >
                      <Fingerprint className="w-5 h-5 text-[#0B2E25]" />
                      <div>
                        <p className="text-xs font-bold text-[#0B2E25]">
                          الحضور والبصمة الذكية
                        </p>
                        <p className="text-[11px] text-slate-500">
                          التقارير، التأخير، وتنبيه 72 ساعة
                        </p>
                      </div>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Distributions (by governorate and category) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {summary.by_governorate.length > 0 && (
              <div className="bg-white rounded-2xl border border-[#BBA168]/50 p-5 shadow-xs space-y-4">
                <h3 className="font-bold text-sm text-[#0B2E25] flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#9E824C]" />
                  <span>التوزيع حسب المحافظة</span>
                </h3>
                <div className="space-y-2">
                  {summary.by_governorate.map((item) => (
                    <div
                      key={item.code}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-[#FAF7F0] border border-[#BBA168]/30"
                    >
                      <span className="text-xs font-semibold text-[#0B2E25]">
                        {item.label_ar}
                      </span>
                      <span className="text-xs font-extrabold text-[#9E824C] px-2.5 py-0.5 rounded-full bg-white border border-[#BBA168]/40">
                        {item.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {summary.by_category.length > 0 && (
              <div className="bg-white rounded-2xl border border-[#BBA168]/50 p-5 shadow-xs space-y-4">
                <h3 className="font-bold text-sm text-[#0B2E25] flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#9E824C]" />
                  <span>التوزيع حسب الفئة الوظيفية</span>
                </h3>
                <div className="space-y-2">
                  {summary.by_category.map((item) => (
                    <div
                      key={item.code}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-[#FAF7F0] border border-[#BBA168]/30"
                    >
                      <span className="text-xs font-semibold text-[#0B2E25]">
                        {item.label_ar}
                      </span>
                      <span className="text-xs font-extrabold text-[#9E824C] px-2.5 py-0.5 rounded-full bg-white border border-[#BBA168]/40">
                        {item.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Recent Pending Leaves and Imports */}
          {(summary.recent_pending_leaves.length > 0 ||
            summary.recent_imports.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {summary.recent_pending_leaves.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#BBA168]/50 p-5 shadow-xs space-y-4">
                  <h3 className="font-bold text-sm text-[#0B2E25] flex items-center gap-2">
                    <FileClock className="w-4 h-4 text-[#9E824C]" />
                    <span>آخر 10 طلبات إجازة معلقة</span>
                  </h3>
                  <div className="space-y-2.5 max-h-48 overflow-y-auto">
                    {summary.recent_pending_leaves.slice(0, 10).map((item) => (
                      <div
                        key={item.request_id}
                        className="p-2.5 rounded-lg bg-[#FAF7F0] border border-[#BBA168]/30 text-xs"
                      >
                        <p className="font-semibold text-[#0B2E25]">
                          {item.employee_name}
                        </p>
                        <p className="text-slate-600">
                          {item.leave_type_name_ar} • {item.duration_days} أيام
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          من {item.start_date} إلى {item.end_date}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {summary.recent_imports.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#BBA168]/50 p-5 shadow-xs space-y-4">
                  <h3 className="font-bold text-sm text-[#0B2E25] flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[#9E824C]" />
                    <span>آخر عمليات استيراد</span>
                  </h3>
                  <div className="space-y-2.5 max-h-48 overflow-y-auto">
                    {summary.recent_imports.slice(0, 10).map((item) => (
                      <div
                        key={item.job_id}
                        className="p-2.5 rounded-lg bg-[#FAF7F0] border border-[#BBA168]/30 text-xs"
                      >
                        <p className="font-semibold text-[#0B2E25]">
                          {item.original_file_name}
                        </p>
                        <p className="text-slate-600">
                          {item.total_rows} صفوف • {item.valid_new_rows} صحيح •
                          {item.error_rows > 0 ? ` ${item.error_rows} خطأ` : ' ✓'}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          الحالة: {item.status}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}