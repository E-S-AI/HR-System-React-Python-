import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Clock,
  Download,
  Fingerprint,
  RefreshCw,
} from 'lucide-react';
import { extractErrorMessage } from '../lib/api';
import {
  downloadMyAttendanceReport,
  fetchMyAttendance,
  type MyAttendanceResponse,
} from '../services/attendance';

function firstDayOfMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function statusBadgeClass(status: string | null): string {
  switch (status) {
    case 'PRESENT':
      return 'bg-emerald-100 text-emerald-800';
    case 'LATE':
    case 'EARLY_LEAVE':
    case 'LATE_AND_EARLY':
    case 'MISSING_PUNCH':
      return 'bg-amber-100 text-amber-900';
    case 'ABSENT':
      return 'bg-red-100 text-red-800';
    case 'ON_LEAVE':
    case 'ON_MISSION':
      return 'bg-blue-100 text-blue-800';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}

export function MyAttendancePage() {
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth);
  const [dateTo, setDateTo] = useState(todayIso);
  const [data, setData] = useState<MyAttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchMyAttendance({ date_from: dateFrom, date_to: dateTo });
      setData(res);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDownload = async () => {
    setDownloading(true);
    setErrorMsg(null);
    try {
      await downloadMyAttendanceReport(dateFrom, dateTo);
    } catch (err) {
      setErrorMsg((err as Error).message || extractErrorMessage(err).summary);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3 border-b-2 border-[#BBA168] pb-3">
        <div className="flex items-center gap-3">
          <Fingerprint className="w-7 h-7 text-[#9E824C]" />
          <div>
            <h1 className="text-2xl font-extrabold text-[#0B2E25]">
              تقرير البصمة والحضور الشخصي
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              سجلات بصمتك اليومية المزامَنة مباشرة مع منصة البصمة الرسمية.
              {data?.last_api_sync_at && (
                <span className="mr-2 font-semibold text-[#0B2E25]">
                  (آخر مزامنة: {new Date(data.last_api_sync_at).toLocaleString('ar')})
                </span>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={downloading}
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{downloading ? 'جاري التحميل...' : 'تنزيل تقريري (Excel)'}</span>
        </button>
      </div>

      {/* فلاتر التاريخ */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/40 p-4 flex flex-wrap items-end gap-3 shadow-xs">
        <div>
          <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">من تاريخ</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-[#0B2E25] mb-1">إلى تاريخ</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
          />
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168] text-xs font-bold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>عرض السجلات</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border-2 border-red-300 text-red-900 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#BBA168]/40 p-12 text-center">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-500 mt-2">جاري تحميل تقرير البصمة...</p>
        </div>
      ) : data ? (
        <>
          {/* بطاقات الملخص */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/40">
              <p className="text-[11px] font-bold text-slate-500">أيام الحضور</p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                {data.summary.present_days}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/40">
              <p className="text-[11px] font-bold text-slate-500">أيام الغياب</p>
              <p className="text-2xl font-extrabold text-red-600 mt-1">
                {data.summary.absent_days}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/40">
              <p className="text-[11px] font-bold text-slate-500">التأخير الصباحي</p>
              <p className="text-2xl font-extrabold text-amber-700 mt-1">
                {data.summary.total_late_minutes}{' '}
                <span className="text-xs font-bold">د</span>
              </p>
              <p className="text-[10px] text-slate-400">{data.summary.late_count} مرة</p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/40">
              <p className="text-[11px] font-bold text-slate-500">الانصراف المبكر</p>
              <p className="text-2xl font-extrabold text-amber-700 mt-1">
                {data.summary.total_early_leave_minutes}{' '}
                <span className="text-xs font-bold">د</span>
              </p>
              <p className="text-[10px] text-slate-400">
                {data.summary.early_leave_count} مرة
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-[#BBA168]/40">
              <p className="text-[11px] font-bold text-slate-500">إجازات / مهمات</p>
              <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
                {data.summary.on_leave_days + data.summary.on_mission_days}
              </p>
              <p className="text-[10px] text-slate-400">
                بصمة ناقصة: {data.summary.missing_punch_count}
              </p>
            </div>
          </div>

          {/* جدول البصمات */}
          <div className="bg-white rounded-2xl border-2 border-[#BBA168]/40 overflow-hidden shadow-xs">
            {data.records.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Calendar className="w-9 h-9 text-[#BBA168] mx-auto" />
                <p className="text-xs font-bold text-slate-500">
                  لا توجد سجلات بصمة مسجّلة خلال هذه الفترة.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right">
                  <thead className="bg-[#0B2E25] text-[#CEB682]">
                    <tr>
                      <th className="px-3 py-2.5 font-bold">التاريخ</th>
                      <th className="px-3 py-2.5 font-bold">أول دخول</th>
                      <th className="px-3 py-2.5 font-bold">آخر خروج</th>
                      <th className="px-3 py-2.5 font-bold">الحالة</th>
                      <th className="px-3 py-2.5 font-bold">تأخير (د)</th>
                      <th className="px-3 py-2.5 font-bold">انصراف مبكر (د)</th>
                      <th className="px-3 py-2.5 font-bold">ملاحظات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.records.map((r, idx) => (
                      <tr
                        key={r.id}
                        className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF7F0]'}
                      >
                        <td className="px-3 py-2 font-mono font-bold text-[#0B2E25]" dir="ltr">
                          {r.attendance_date}
                        </td>
                        <td className="px-3 py-2 font-mono" dir="ltr">
                          {r.first_in ? r.first_in.slice(0, 5) : '—'}
                        </td>
                        <td className="px-3 py-2 font-mono" dir="ltr">
                          {r.last_out ? r.last_out.slice(0, 5) : '—'}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${statusBadgeClass(
                              r.final_system_status
                            )}`}
                          >
                            {r.final_system_status_label_ar || r.final_system_status || '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {r.late_minutes > 0 ? (
                            <span className="text-amber-800 font-bold inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {r.late_minutes}
                            </span>
                          ) : (
                            '0'
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {r.early_leave_minutes > 0 ? (
                            <span className="text-amber-800 font-bold">
                              {r.early_leave_minutes}
                            </span>
                          ) : (
                            '0'
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {r.review_notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}