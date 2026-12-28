import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  Clock,
  Plus,
  Upload,
  X,
  XCircle,
  FileCheck,
  Download,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import { openPdfBlob } from '../../services/employeeFiles';
import {
  createLeaveRequest,
  fetchMyLeaveBalances,
  fetchMyLeaveRequests,
  uploadLeaveRequestPaper,
  cancelLeaveRequest,
  extractBlobError,
  downloadLeaveRequestPaper,
} from '../../services/leaves';
import { fetchLeaveTypes } from '../../services/lookups';
import type { BalanceRead, LeaveRequestRead } from '../../types/leaves';
import type { LeaveType } from '../../types/org';

interface MyLeavesTabProps {
  employeeId: number;
}

function isTerminalStatus(status: string): boolean {
  const s = (status || '').toUpperCase();
  return (
    s === 'APPROVED' ||
    s === 'CANCELLED' ||
    s === 'CANCELED' ||
    s.includes('REJECT') ||
    s.includes('EXPIRE')
  );
}

function isAwaitingPaperStatus(status: string): boolean {
  const s = (status || '').toUpperCase();
  return s.includes('PAPER') || s.includes('AWAIT');
}

export function MyLeavesTab({ employeeId }: MyLeavesTabProps) {
  const [balances, setBalances] = useState<BalanceRead[]>([]);
  const [requests, setRequests] = useState<LeaveRequestRead[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal: submit request
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [leaveTypeCode, setLeaveTypeCode] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [reason, setReason] = useState('');

  const [submitting, setSubmitting] = useState(false);

  // Upload paper modal
  const [uploadRequestId, setUploadRequestId] = useState<number | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const selectedLeaveType = useMemo(
    () => leaveTypes.find((lt) => lt.code === leaveTypeCode) || null,
    [leaveTypeCode, leaveTypes]
  );

  const employeeAllowedTypes = useMemo(
    () => leaveTypes.filter((lt) => lt.allow_employee_request),
    [leaveTypes]
  );

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [balData, reqData, ltData] = await Promise.all([
        fetchMyLeaveBalances(),
        fetchMyLeaveRequests(),
        fetchLeaveTypes(),
      ]);
      setBalances(balData);
      setRequests(reqData);
      setLeaveTypes(ltData);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (employeeId) loadData();
  }, [employeeId]);

  const openSubmitModal = () => {
    setShowSubmitModal(true);
    setLeaveTypeCode('');
    setStartDate('');
    setEndDate('');
    setStartTime('');
    setEndTime('');
    setReason('');
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const created = await createLeaveRequest({
        leave_type_code: leaveTypeCode as 'ADMIN' | 'HOURLY' | 'MISSION',
        start_date: startDate,
        end_date: endDate || null,
        start_time: startTime || null,
        end_time: endTime || null,
        reason: reason.trim() || null,
      });

      setShowSubmitModal(false);
      await loadData();

      if (created.status === 'PENDING_MANAGER_APPROVAL') {
        setSuccessMsg(
          `تم إرسال الطلب (#${created.id}) بنجاح وهو الآن بانتظار موافقة المدير المباشر.`
        );
      } else {
        setSuccessMsg(
          `تم إرسال الطلب (#${created.id}) بنجاح وأُحيل مباشرة إلى الموارد البشرية للاعتماد.`
        );
      }
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadPaper = async () => {
    if (!uploadRequestId || !uploadFile) return;
    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await uploadLeaveRequestPaper(uploadRequestId, uploadFile);
      const doneId = uploadRequestId;
      setUploadRequestId(null);
      setUploadFile(null);
      await loadData();
      setSuccessMsg(`تم رفع الورقة الموقّعة للطلب (#${doneId}) بنجاح.`);
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadPaper = async (requestId: number) => {
    setErrorMsg(null);
    try {
      await downloadLeaveRequestPaper(requestId);
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    }
  };

  const handlePreviewPaper = async (requestId: number) => {
    setErrorMsg(null);
    try {
      await openPdfBlob(`/leave-requests/${requestId}/paper?inline=true`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleCancel = async (requestId: number) => {
    if (!confirm('هل أنت متأكد من إلغاء هذا الطلب؟')) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await cancelLeaveRequest(requestId);
      await loadData();
      setSuccessMsg(`تم إلغاء الطلب (#${requestId}) بنجاح.`);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-[#0B2E25]">جاري التحميل...</p>
        </div>
      </div>
    );
  }

  const currentYearBalances = balances.filter(
    (b) => b.year === new Date().getFullYear()
  );

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border-2 border-red-300 text-red-900 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-xl bg-green-50 border-2 border-green-300 text-green-900 text-xs flex items-start gap-2 font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-green-700" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Balances Section */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <Clock className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            أرصدة إجازاتي الحالية ({currentYearBalances.length})
          </h3>
        </div>

        {currentYearBalances.length === 0 && (
          <p className="text-xs text-slate-500">لا توجد أرصدة لهذا العام بعد.</p>
        )}

        {currentYearBalances.map((bal) => {
           const mpd = bal.minutes_per_day || 480;
           const safeRem = Math.max(0, bal.remaining_minutes);
           const days = Math.floor(safeRem / mpd);
           const remainMin = safeRem % mpd;
           const hours = Math.floor(remainMin / 60);
           const mins = remainMin % 60;

           const monthlyMin = bal.monthly_accrual_minutes ?? Math.round(bal.entitled_minutes / 12);
           const mDays = Math.floor(monthlyMin / mpd);
           const mHours = Math.round((monthlyMin % mpd) / 60);
           const annualDays = (bal.entitled_minutes / mpd).toFixed(1);
           const isCumulative = bal.accrual_mode !== 'ANNUAL_UPFRONT';

           return (
             <div
               key={bal.id}
               className="p-4 border border-[#BBA168]/40 rounded-xl bg-[#FAF7F0] space-y-2"
             >
               <div className="flex items-center justify-between gap-2">
                 <span className="text-sm font-bold text-[#0B2E25]">
                   {bal.leave_type_name_ar}
                 </span>
                 <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0B2E25] text-[#CEB682]">
                   {isCumulative ? 'تراكمي شهري' : 'سنوي كامل'}
                 </span>
               </div>

               <div>
                 <div className="text-[11px] text-slate-500 font-semibold">
                   المتاح للسحب حتى اليوم:
                 </div>
                 <div className="text-lg font-extrabold text-[#9E824C]">
                   {days} يوم {hours > 0 && `· ${hours} ساعة`}{' '}
                   {mins > 0 && `· ${mins} دقيقة`}
                 </div>
               </div>

               {bal.is_unlocked === false && bal.unlock_date && (
                 <div className="p-2 rounded-lg bg-amber-50 border border-amber-300 text-[11px] font-bold text-amber-900">
                   يُفتح طلب الإجازات بتاريخ: <span dir="ltr">{bal.unlock_date}</span>
                 </div>
               )}

               <div className="text-xs text-slate-600 space-y-0.5 pt-1 border-t border-[#BBA168]/25">
                 {isCumulative && (
                   <div>
                     • التراكم الشهري: {mDays} يوم{mHours > 0 ? ` و${mHours} ساعة` : ''} (
                     {monthlyMin} د/شهر)
                   </div>
                 )}
                 <div>
                   • المتراكم حتى اليوم: {bal.accrued_minutes ?? bal.entitled_minutes} دقيقة (من سقف {annualDays} يوم سنوياً)
                 </div>
                 <div>
                   • المستخدم: {bal.used_minutes} دقيقة • المحجوز: {bal.reserved_minutes} دقيقة
                 </div>
                 <div className="text-[11px] text-slate-400">
                   (اليوم الوظيفي = {mpd / 60} ساعات / {mpd} دقيقة)
                 </div>
               </div>
             </div>
           );
         })}
      </div>

      {/* Requests Section */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-[#9E824C]" />
            <h3 className="text-sm font-extrabold text-[#0B2E25]">
              طلبات إجازاتي ({requests.length})
            </h3>
          </div>

          <button
            type="button"
            onClick={openSubmitModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>طلب إجازة / مهمة جديدة</span>
          </button>
        </div>

        {requests.length === 0 && (
          <p className="text-xs text-slate-500">لم تقم بتقديم أي طلب بعد.</p>
        )}

        {requests.length > 0 && (
          <div className="overflow-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F4EFE2] text-[#0B2E25] font-bold border-b-2 border-[#BBA168]">
                <tr>
                  <th className="p-2.5 text-right">#</th>
                  <th className="p-2.5 text-right">النوع</th>
                  <th className="p-2.5 text-right">التاريخ</th>
                  <th className="p-2.5 text-right">المدة</th>
                  <th className="p-2.5 text-right">الحالة</th>
                  <th className="p-2.5 text-right">موافقة المدير / المرفق</th>
                  <th className="p-2.5 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#BBA168]/20">
                {requests.map((req) => {
                  const terminal = isTerminalStatus(req.status);
                  const awaitingPaper = isAwaitingPaperStatus(req.status);
                  const canCancel = !terminal;
                  const canUploadPaper = awaitingPaper && !req.paper_uploaded;
                  const paperOverdue =
                    canUploadPaper &&
                    Boolean(req.attachment_deadline_at) &&
                    new Date(req.attachment_deadline_at!).getTime() < Date.now();

                  return (
                    <tr key={req.id} className="hover:bg-[#FAF7F0]">
                      <td className="p-2.5 font-medium">{req.id}</td>
                      <td className="p-2.5 font-bold text-[#0B2E25]">
                        {req.leave_type_name_ar}
                      </td>
                      <td className="p-2.5 font-mono">
                        {req.start_date}
                        {req.end_date && req.end_date !== req.start_date
                          ? ` → ${req.end_date}`
                          : ''}
                      </td>
                      <td className="p-2.5">{req.duration_days} يوم</td>
                      <td className="p-2.5">
                        <span
                          className={`inline-block px-2 py-1 rounded-md text-xs font-bold ${
                            req.status === 'APPROVED'
                              ? 'bg-green-100 text-green-800'
                              : req.status.includes('REJECT') || req.status.includes('EXPIRE')
                                ? 'bg-red-100 text-red-800'
                                : req.status.includes('CANCEL')
                                  ? 'bg-slate-100 text-slate-600'
                                  : awaitingPaper || req.status === 'PENDING_MANAGER_APPROVAL'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {req.status_label_ar || req.status}
                        </span>
                      </td>
                      <td className="p-2.5">
                        {req.paper_uploaded && (
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handlePreviewPaper(req.id)}
                              className="text-emerald-700 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <FileCheck className="w-4 h-4" />
                              <span>معاينة المرفق</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPaper(req.id)}
                              className="text-[#0B2E25] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                              <span>تنزيل</span>
                            </button>
                          </div>
                        )}
                        {canUploadPaper && (
                          <button
                            type="button"
                            onClick={() => {
                              setUploadRequestId(req.id);
                              setUploadFile(null);
                              setErrorMsg(null);
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                              paperOverdue
                                ? 'bg-red-50 border-red-400 text-red-700 hover:bg-red-100'
                                : 'bg-amber-50 border-amber-400 text-amber-900 hover:bg-amber-100'
                            }`}
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {paperOverdue ? 'متأخر! رفع الورقة' : 'رفع صورة الورقة'}
                            </span>
                          </button>
                        )}
                        {!canUploadPaper && !req.paper_uploaded && (
                          req.manager_reviewer_name ? (
                            <div className="text-[11px] space-y-0.5">
                              <div className="font-bold text-[#0B2E25]">
                                {req.status === 'REJECTED_BY_MANAGER' ? 'رُفض من: ' : 'موافقة: '}
                                {req.manager_reviewer_name}
                              </div>
                              {req.manager_notes && (
                                <div className="text-slate-500 truncate max-w-[180px]" title={req.manager_notes}>
                                  {req.manager_notes}
                                </div>
                              )}
                            </div>
                          ) : req.status === 'PENDING_MANAGER_APPROVAL' ? (
                            <span className="text-amber-800 font-semibold text-[11px]">
                              بانتظار المدير المباشر
                            </span>
                          ) : (
                            <span className="text-slate-400">مسار إلكتروني</span>
                          )
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        {canCancel ? (
                          <button
                            type="button"
                            onClick={() => handleCancel(req.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-500 text-red-700 hover:bg-red-50 text-xs font-bold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>إلغاء</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ===== Submit Request Modal ===== */}
      {showSubmitModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleSubmitRequest}
            className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#0B2E25]">
                طلب إجازة / مهمة جديدة
              </h3>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="text-slate-400 hover:text-[#0B2E25] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border-2 border-red-300 text-red-900 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                نوع الإجازة / المهمة *
              </label>
              <select
                value={leaveTypeCode}
                onChange={(e) => setLeaveTypeCode(e.target.value)}
                required
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
              >
                <option value="">-- اختر النوع --</option>
                {employeeAllowedTypes.map((lt) => (
                  <option key={lt.code} value={lt.code}>
                    {lt.name_ar}
                  </option>
                ))}
              </select>
              {selectedLeaveType && (
                <p className="text-xs text-[#0B2E25] mt-1 font-semibold">
                  ✓ يتم إرسال الطلب إلكترونياً إلى مديرك المباشر للموافقة ثم يُحال تلقائياً للموارد البشرية (بدون ورقيات).
                </p>
              )}
              {selectedLeaveType?.code === 'ADMIN' && (
                <p className="text-xs text-red-700 mt-1 font-bold">
                  ⚠ تنبيه: الإجازة الإدارية غير مسموح بها قبل انقضاء فترة التجربة
                  (3 أشهر) من تاريخ المباشرة بالعمل في الدولة.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                  تاريخ البداية *
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                  تاريخ النهاية
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
            </div>

            {(selectedLeaveType?.code === 'HOURLY' || selectedLeaveType?.code === 'MISSION') && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                    وقت البداية (HH:MM)
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                    وقت النهاية
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                السبب (اختياري)
              </label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                maxLength={1000}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                placeholder="وصف مختصر (اختياري)"
              />
            </div>



            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'جاري الإرسال...' : 'إرسال الطلب'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===== Upload Paper Modal ===== */}
      {uploadRequestId && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#0B2E25]">
                رفع الورقة الموقّعة للطلب #{uploadRequestId}
              </h3>
              <button
                type="button"
                onClick={() => setUploadRequestId(null)}
                className="text-slate-400 hover:text-[#0B2E25] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border-2 border-red-300 text-red-900 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                اختر الملف (PNG / JPG / JPEG / PDF)
              </label>
              <input
                type="file"
                accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf"
                onChange={(e) =>
                  setUploadFile(e.target.files ? e.target.files[0] : null)
                }
                className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#0B2E25] file:text-[#CEB682] file:text-xs file:font-bold file:cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setUploadRequestId(null)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleUploadPaper}
                disabled={!uploadFile || uploading}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {uploading ? 'جاري الرفع...' : 'رفع الورقة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}