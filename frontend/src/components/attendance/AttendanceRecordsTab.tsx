import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Search, X } from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import {
  downloadAttendanceReport,
  fetchAttendanceRecords,
  reEvaluateRecord,
  reviewAttendanceRecord,
} from '../../services/attendance';
import type {
  AttendanceListParams,
  AttendanceRecordRead,
  AttendanceReview,
} from '../../types/attendance';
import { useLabels } from '../../context/LabelsContext';
import { useAuth } from '../../context/AuthContext';

const STATUS_OPTIONS = [
  { value: '', label: 'كل الحالات' },
  { value: 'PRESENT', label: 'حاضر' },
  { value: 'LATE', label: 'تأخير' },
  { value: 'EARLY_LEAVE', label: 'انصراف مبكر' },
  { value: 'LATE_AND_EARLY', label: 'تأخير وانصراف مبكر' },
  { value: 'ABSENT', label: 'غائب' },
  { value: 'MISSING_PUNCH', label: 'بصمة ناقصة' },
  { value: 'ON_LEAVE', label: 'في إجازة' },
  { value: 'ON_MISSION', label: 'في مهمة رسمية' },
  { value: 'OFFICIAL_HOLIDAY', label: 'عطلة رسمية' },
  { value: 'WEEKEND', label: 'عطلة أسبوعية' },
  { value: 'UNMAPPED_USER', label: 'غير مرتبط بموظف' },
];

const REVIEW_STATUSES: AttendanceReview['final_system_status'][] = [
  'PRESENT',
  'LATE',
  'EARLY_LEAVE',
  'LATE_AND_EARLY',
  'ON_LEAVE',
  'ON_MISSION',
  'OFFICIAL_HOLIDAY',
  'WEEKEND',
  'ABSENT',
  'MISSING_PUNCH',
];

function statusBadge(status: string | null, label: string | null) {
  const colorMap: Record<string, string> = {
    PRESENT: 'bg-green-100 text-green-800',
    LATE: 'bg-yellow-100 text-yellow-800',
    EARLY_LEAVE: 'bg-orange-100 text-orange-800',
    LATE_AND_EARLY: 'bg-orange-200 text-orange-900',
    ABSENT: 'bg-red-100 text-red-800',
    MISSING_PUNCH: 'bg-purple-100 text-purple-800',
    ON_LEAVE: 'bg-blue-100 text-blue-800',
    ON_MISSION: 'bg-cyan-100 text-cyan-800',
    OFFICIAL_HOLIDAY: 'bg-indigo-100 text-indigo-800',
    WEEKEND: 'bg-slate-100 text-slate-600',
    UNMAPPED_USER: 'bg-rose-100 text-rose-800',
  };
  const cls = colorMap[status || ''] || 'bg-slate-100 text-slate-600';
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${cls}`}>
      {label || status || '—'}
    </span>
  );
}

export function AttendanceRecordsTab() {
  const { getLabel } = useLabels();
  const { hasRole } = useAuth();
  const canManage = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR', 'DIRECTORATE_HR');

  const todayDate = new Date();
  const weekAgoDate = new Date(todayDate);
  weekAgoDate.setDate(todayDate.getDate() - 7);
  const today = todayDate.toISOString().slice(0, 10);
  const weekAgo = weekAgoDate.toISOString().slice(0, 10);

  const [filters, setFilters] = useState<AttendanceListParams>({
    date_from: weekAgo,
    date_to: today,
    status: '',
    limit: 200,
    offset: 0,
  });
  const [records, setRecords] = useState<AttendanceRecordRead[]>([]);
  const [loading, setLoading] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Review modal
  const [reviewRecord, setReviewRecord] = useState<AttendanceRecordRead | null>(null);
  const [reviewStatus, setReviewStatus] =
    useState<AttendanceReview['final_system_status']>('PRESENT');
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [reEvaluating, setReEvaluating] = useState<number | null>(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: AttendanceListParams = { ...filters };
      if (!params.status) delete params.status;
      const data = await fetchAttendanceRecords(params);
      setRecords(data);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const handleDownloadReport = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!filters.date_from || !filters.date_to) {
      setErrorMsg('يرجى تحديد تاريخ البداية (من تاريخ) وتاريخ النهاية (إلى تاريخ) لتنزيل التقرير.');
      return;
    }
    if (filters.date_to < filters.date_from) {
      setErrorMsg('تاريخ النهاية يجب أن يكون بعد أو يساوي تاريخ البداية.');
      return;
    }

    setDownloadingReport(true);
    try {
      await downloadAttendanceReport({
        date_from: filters.date_from,
        date_to: filters.date_to,
        employee_id: filters.employee_id,
        status: filters.status || undefined,
      });
      setSuccessMsg('تم تجهيز وتنزيل تقرير الحضور والغياب والتأخير بنجاح.');
    } catch (err) {
      setErrorMsg((err as Error).message || 'تعذر تنزيل التقرير.');
    } finally {
      setDownloadingReport(false);
    }
  };

  const openReview = (rec: AttendanceRecordRead) => {
    setReviewRecord(rec);
    const current = rec.final_system_status as AttendanceReview['final_system_status'];
    setReviewStatus(REVIEW_STATUSES.includes(current) ? current : 'PRESENT');
    setReviewNotes(rec.review_notes || '');
    setErrorMsg(null);
  };

  const handleReview = async () => {
    if (!reviewRecord) return;
    setReviewing(true);
    setErrorMsg(null);
    try {
      await reviewAttendanceRecord(reviewRecord.id, {
        final_system_status: reviewStatus,
        review_notes: reviewNotes || undefined,
      });
      setSuccessMsg('تم حفظ المراجعة بنجاح.');
      setReviewRecord(null);
      await loadRecords();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setReviewing(false);
    }
  };

  const handleReEvaluate = async (id: number) => {
    setReEvaluating(id);
    setErrorMsg(null);
    try {
      await reEvaluateRecord(id);
      setSuccessMsg('تمت إعادة التقييم بنجاح.');
      await loadRecords();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setReEvaluating(null);
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border-2 border-red-300 text-red-900 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl bg-green-50 border-2 border-green-300 text-green-900 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Filters & Report Export */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-4 flex flex-wrap gap-3 items-end justify-between shadow-sm">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-bold mb-1 text-[#0B2E25]">من تاريخ</label>
            <input
              type="date"
              value={filters.date_from || ''}
              onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))}
              className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1 text-[#0B2E25]">إلى تاريخ</label>
            <input
              type="date"
              value={filters.date_to || ''}
              onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))}
              className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1 text-[#0B2E25]">الحالة</label>
            <select
              value={filters.status || ''}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
              className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none bg-white"
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1 text-[#0B2E25]">رقم الموظف</label>
            <input
              type="number"
              placeholder="اختياري"
              value={filters.employee_id || ''}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  employee_id: e.target.value ? Number(e.target.value) : undefined,
                }))
              }
              className="w-28 px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              dir="ltr"
            />
          </div>
          <button
            type="button"
            onClick={loadRecords}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span>بحث</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleDownloadReport}
          disabled={downloadingReport}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border-2 border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
        >
          <Download className="w-4 h-4 text-[#9E824C]" />
          <span>
            {downloadingReport
              ? 'جاري تجهيز التقرير...'
              : 'تنزيل تقرير الحضور والغياب والتأخير (Excel)'}
          </span>
        </button>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
        </div>
      ) : records.length === 0 ? (
        <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-8 text-center text-xs text-slate-500 shadow-sm">
          لا توجد سجلات بالمعايير المحددة.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border-2 border-[#BBA168]/40 shadow-sm">
          <table className="w-full text-xs text-right bg-white">
            <thead className="bg-[#0B2E25] text-[#CEB682]">
              <tr>
                <th className="px-3 py-3 font-bold">التاريخ</th>
                <th className="px-3 py-3 font-bold">الموظف</th>
                <th className="px-3 py-3 font-bold">معرف البصمة</th>
                <th className="px-3 py-3 font-bold">أول دخول</th>
                <th className="px-3 py-3 font-bold">آخر خروج</th>
                <th className="px-3 py-3 font-bold">الحالة</th>
                <th className="px-3 py-3 font-bold text-center">تأخير (د)</th>
                <th className="px-3 py-3 font-bold text-center">انصراف مبكر (د)</th>
                <th className="px-3 py-3 font-bold">المصدر</th>
                {canManage && <th className="px-3 py-3 font-bold">الإجراءات</th>}
              </tr>
            </thead>
            <tbody>
              {records.map((rec, idx) => (
                <tr key={rec.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF7F0]'}>
                  <td className="px-3 py-2.5 font-mono">{rec.attendance_date}</td>
                  <td className="px-3 py-2.5">
                    {rec.employee_name || rec.biometric_employee_name ? (
                      <div className="flex flex-col">
                        <span className="font-semibold text-[#0B2E25]">
                          {rec.employee_name || rec.biometric_employee_name}
                        </span>
                        {!rec.employee_id && (
                          <span className="text-[10px] text-rose-600 font-bold">
                            غير مرتبط بسجل موظف
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">غير مرتبط</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-500">
                    {rec.biometric_user_id}
                  </td>
                  <td className="px-3 py-2.5 font-mono">{rec.first_in || '—'}</td>
                  <td className="px-3 py-2.5 font-mono">{rec.last_out || '—'}</td>
                  <td className="px-3 py-2.5">
                    {statusBadge(rec.final_system_status, rec.final_system_status_label_ar)}
                    {rec.reviewed_by_user_id && (
                      <span className="mr-1 text-[9px] text-indigo-600 font-bold">مراجع</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono">
                    {rec.late_minutes > 0 ? rec.late_minutes : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono">
                    {rec.early_leave_minutes > 0 ? rec.early_leave_minutes : '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    {getLabel('attendance_source', rec.source_type) ||
                      rec.source_type_label_ar ||
                      rec.source_type}
                  </td>
                  {canManage && (
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => openReview(rec)}
                          className="px-2 py-1 rounded-lg bg-[#0B2E25] text-[#CEB682] text-[10px] font-bold hover:bg-[#114235] border border-[#BBA168] cursor-pointer"
                        >
                          مراجعة
                        </button>
                        {rec.employee_id && (
                          <button
                            type="button"
                            disabled={reEvaluating === rec.id}
                            onClick={() => handleReEvaluate(rec.id)}
                            className="px-2 py-1 rounded-lg bg-indigo-700 text-white text-[10px] font-bold hover:bg-indigo-800 disabled:opacity-50 cursor-pointer"
                          >
                            {reEvaluating === rec.id ? '...' : 'إعادة تقييم'}
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Review Modal */}
      {reviewRecord && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-[#0B2E25]">
                مراجعة سجل الحضور
              </h3>
              <button
                type="button"
                onClick={() => setReviewRecord(null)}
                className="text-slate-400 hover:text-[#0B2E25] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs space-y-1 text-slate-600 bg-[#FAF7F0] rounded-xl p-3">
              <p>
                <span className="font-bold">التاريخ:</span> {reviewRecord.attendance_date}
              </p>
              <p>
                <span className="font-bold">الموظف:</span>{' '}
                {reviewRecord.employee_name ||
                  reviewRecord.biometric_employee_name ||
                  reviewRecord.biometric_user_id}
              </p>
              <p>
                <span className="font-bold">الحالة الحالية:</span>{' '}
                {reviewRecord.final_system_status_label_ar ||
                  reviewRecord.final_system_status ||
                  '—'}
              </p>
            </div>
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                الحالة الجديدة *
              </label>
              <select
                value={reviewStatus}
                onChange={(e) =>
                  setReviewStatus(e.target.value as AttendanceReview['final_system_status'])
                }
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none bg-white"
              >
                {REVIEW_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {getLabel('attendance_status', s) || s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                ملاحظات المراجعة
              </label>
              <textarea
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="اختياري..."
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none resize-none"
              />
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setReviewRecord(null)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleReview}
                disabled={reviewing}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {reviewing ? 'جاري الحفظ...' : 'حفظ المراجعة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}