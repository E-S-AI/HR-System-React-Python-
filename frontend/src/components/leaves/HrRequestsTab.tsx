import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  FileText,
  Filter,
  Plus,
  Search,
  X,
  AlertCircle,
  Upload,
} from 'lucide-react';
import { api, extractErrorMessage, toAsciiDigits } from '../../lib/api';
import { openPdfBlob } from '../../services/employeeFiles';
import { fetchEmployees } from '../../services/employees';
import { fetchLeaveTypes } from '../../services/lookups';
import {
  approveLeaveRequest,
  createHRDirectDecision,
  downloadLeaveRequestPaper,
  downloadLeaveRequestsExport,
  extractBlobError,
  fetchLeaveRequestDetail,
  fetchLeaveRequestLogs,
  fetchLeaveRequestsForHR,
  rejectLeaveRequest,
  uploadLeaveRequestPaper,
  expireOverdueLeaveRequests,
} from '../../services/leaves';
import type { ApprovalLogRead, LeaveRequestRead } from '../../types/leaves';
import { DECISION_LEAVE_TYPE_CODES } from '../../types/leaves';
import type { EmployeeRead } from '../../types/employee';
import type { LeaveType, LookupLabelItem } from '../../types/org';
import { useLabels } from '../../context/LabelsContext';
import { useAuth } from '../../context/AuthContext';

function isTerminalStatus(status: string): boolean {
  const s = (status || '').toUpperCase();
  return (
    s === 'APPROVED' ||
    s.includes('CANCEL') ||
    s.includes('REJECT') ||
    s.includes('EXPIRE')
  );
}

function isAwaitingPaperStatus(status: string): boolean {
  const s = (status || '').toUpperCase();
  return s.includes('PAPER') || s.includes('AWAIT');
}

interface HrRequestsTabProps {
  onChanged?: () => void;
}

export function HrRequestsTab({ onChanged }: HrRequestsTabProps) {
  const { getLabel } = useLabels();
  const { hasRole } = useAuth();
  const canExpire = hasRole('CENTRAL_ADMIN');
  const canExport = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR');

  const [items, setItems] = useState<LeaveRequestRead[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [statusOptions, setStatusOptions] = useState<LookupLabelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters
  const [filterStatus, setFilterStatus] = useState('');
  const [filterLeaveType, setFilterLeaveType] = useState('');
  const [filterEmployeeId, setFilterEmployeeId] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  // Detail modal
  const [detailItem, setDetailItem] = useState<LeaveRequestRead | null>(null);
  const [detailLogs, setDetailLogs] = useState<ApprovalLogRead[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // Approve / Reject modal
  const [decideRequestId, setDecideRequestId] = useState<number | null>(null);
  const [decideMode, setDecideMode] = useState<'approve' | 'reject'>('approve');
  const [decideNotes, setDecideNotes] = useState('');
  const [decisionNumber, setDecisionNumber] = useState('');
  const [deciding, setDeciding] = useState(false);

  // HR Direct Decision modal
  const [showHrDecision, setShowHrDecision] = useState(false);
  const [employees, setEmployees] = useState<EmployeeRead[]>([]);
  const [empSearch, setEmpSearch] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeRead | null>(null);
  const [hrLeaveType, setHrLeaveType] = useState('');
  const [hrStartDate, setHrStartDate] = useState('');
  const [hrEndDate, setHrEndDate] = useState('');
  const [hrDecisionNumber, setHrDecisionNumber] = useState('');
  const [hrReason, setHrReason] = useState('');
  const [hrNotes, setHrNotes] = useState('');
  const [hrFile, setHrFile] = useState<File | null>(null);
  const [savingHrDecision, setSavingHrDecision] = useState(false);
  const [expiring, setExpiring] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: Record<string, string | number> = {};
      if (filterStatus) params.status = filterStatus;
      if (filterLeaveType) params.leave_type_code = filterLeaveType;
      if (filterEmployeeId.trim()) params.employee_id = toAsciiDigits(filterEmployeeId.trim());
      if (filterDateFrom) params.date_from = filterDateFrom;
      if (filterDateTo) params.date_to = filterDateTo;

      const data = await fetchLeaveRequestsForHR(params);
      setItems(data);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterLeaveType, filterEmployeeId, filterDateFrom, filterDateTo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    fetchLeaveTypes()
      .then(setLeaveTypes)
      .catch(() => {});
    api
      .get<Record<string, LookupLabelItem[]>>('/lookups/labels')
      .then((res) => {
        if (Array.isArray(res.data?.leave_status)) {
          setStatusOptions(res.data.leave_status);
        }
      })
      .catch(() => {});
  }, []);

  const loadDetail = async (requestId: number) => {
    setDetailLoading(true);
    setErrorMsg(null);
    try {
      const [req, logs] = await Promise.all([
        fetchLeaveRequestDetail(requestId),
        fetchLeaveRequestLogs(requestId),
      ]);
      setDetailItem(req);
      setDetailLogs(logs);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDecide = async () => {
    if (!decideRequestId) return;
    setDeciding(true);
    setErrorMsg(null);
    try {
      if (decideMode === 'approve') {
        await approveLeaveRequest(decideRequestId, {
          notes: decideNotes.trim() || null,
          decision_number: toAsciiDigits(decisionNumber).trim() || null,
        });
        setSuccessMsg('تم اعتماد الطلب بنجاح.');
      } else {
        await rejectLeaveRequest(decideRequestId, {
          notes: decideNotes.trim(),
        });
        setSuccessMsg('تم رفض الطلب بنجاح.');
      }
      setDecideRequestId(null);
      setDecideNotes('');
      setDecisionNumber('');
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setDeciding(false);
    }
  };

  const handleExpireOverdue = async () => {
    setExpiring(true);
    setErrorMsg(null);
    try {
      const res = await expireOverdueLeaveRequests();
      setSuccessMsg(`تم رفض ${res.rejected} طلب منتهي.`);
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setExpiring(false);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    setErrorMsg(null);
    try {
      const params: Record<string, string | number> = {};
      if (filterStatus) params.status = filterStatus;
      if (filterLeaveType) params.leave_type_code = filterLeaveType;
      if (filterEmployeeId.trim()) params.employee_id = Number(toAsciiDigits(filterEmployeeId.trim()));
      if (filterDateFrom) params.date_from = filterDateFrom;
      if (filterDateTo) params.date_to = filterDateTo;

      await downloadLeaveRequestsExport(params);
      setSuccessMsg('تم تصدير ملف الإجازات (Excel) بنجاح.');
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    } finally {
      setExporting(false);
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

  const handleDownloadPaper = async (requestId: number) => {
    setErrorMsg(null);
    try {
      await downloadLeaveRequestPaper(requestId);
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    }
  };

  const handleUploadPaperOnBehalf = async (requestId: number, file: File) => {
    setErrorMsg(null);
    try {
      await uploadLeaveRequestPaper(requestId, file);
      setSuccessMsg('تم رفع الورقة نيابة عن الموظف.');
      await loadData();
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    }
  };

  const searchEmployees = useCallback(async (search: string) => {
    try {
      const data = await fetchEmployees({ search: search || undefined, limit: 30 });
      setEmployees(data);
    } catch {
      // صامت
    }
  }, []);

  useEffect(() => {
    if (showHrDecision) {
      searchEmployees('');
    }
  }, [showHrDecision, searchEmployees]);

  const handleSaveHrDecision = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee || !hrFile) return;
    setSavingHrDecision(true);
    setErrorMsg(null);
    try {
      await createHRDirectDecision(
        {
          employee_id: selectedEmployee.id,
          leave_type_code: hrLeaveType as 'UNPAID' | 'SICK' | 'MARRIAGE' | 'DEATH' | 'HAJJ',
          start_date: hrStartDate,
          end_date: hrEndDate,
          hr_decision_number: toAsciiDigits(hrDecisionNumber).trim(),
          reason: hrReason.trim() || null,
          notes: hrNotes.trim() || null,
        },
        hrFile
      );
      setShowHrDecision(false);
      setSelectedEmployee(null);
      setHrLeaveType('');
      setHrStartDate('');
      setHrEndDate('');
      setHrDecisionNumber('');
      setHrReason('');
      setHrNotes('');
      setHrFile(null);
      setSuccessMsg('تم تسجيل إجازة القرار بنجاح.');
      await loadData();
      onChanged?.();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSavingHrDecision(false);
    }
  };

  const now = Date.now();
  const isExpiringOrOverdue = (req: LeaveRequestRead): 'ok' | 'soon' | 'overdue' | null => {
    if (req.paper_uploaded || !req.attachment_deadline_at) return null;
    if (isTerminalStatus(req.status)) return null;
    const deadline = new Date(req.attachment_deadline_at).getTime();
    if (deadline < now) return 'overdue';
    if (deadline - now < 24 * 3600 * 1000) return 'soon';
    return 'ok';
  };

  const leaveTypeName = (code: string) =>
    leaveTypes.find((lt) => lt.code === code)?.name_ar || code;

  return (
    <div className="space-y-5">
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

      {/* HR Direct Decision, Export & Expire buttons */}
      <div className="flex justify-end gap-2 flex-wrap">
        {canExport && (
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border-2 border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#9E824C]" />
            <span>{exporting ? 'جاري التصدير...' : 'تصدير الإجازات (Excel)'}</span>
          </button>
        )}
        {canExpire && (
          <button
            type="button"
            onClick={handleExpireOverdue}
            disabled={expiring}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#9E824C] text-[#9E824C] hover:bg-[#F4EFE2] text-xs font-bold disabled:opacity-50 cursor-pointer"
            title="رفض الطلبات المنتهية تلقائياً"
          >
            <AlertCircle className="w-4 h-4" />
            <span>{expiring ? 'جاري المعالجة...' : 'رفض الطلبات المنتهية'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowHrDecision(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>تسجيل إجازة بقرار مباشر</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-4 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="w-4 h-4 text-[#9E824C]" />
          <span className="text-xs font-bold text-[#0B2E25]">تصفية الطلبات</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
          >
            <option value="">كل الحالات</option>
            {statusOptions.map((s) => (
              <option key={s.code} value={s.code}>
                {s.label_ar || getLabel('leave_status', s.code)}
              </option>
            ))}
          </select>
          <select
            value={filterLeaveType}
            onChange={(e) => setFilterLeaveType(e.target.value)}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
          >
            <option value="">كل الأنواع</option>
            {leaveTypes.map((lt) => (
              <option key={lt.code} value={lt.code}>
                {lt.name_ar}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={filterEmployeeId}
            onChange={(e) => setFilterEmployeeId(e.target.value)}
            placeholder="رقم الموظف (ID)"
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
          />
          <input
            type="date"
            value={filterDateFrom}
            onChange={(e) => setFilterDateFrom(e.target.value)}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
          />
          <input
            type="date"
            value={filterDateTo}
            onChange={(e) => setFilterDateTo(e.target.value)}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
          />
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <ClipboardList className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            طلبات الإجازات ({items.length})
          </h3>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <p className="text-xs text-slate-500">لا توجد طلبات مطابقة.</p>
        ) : (
          <div className="overflow-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F4EFE2] text-[#0B2E25] font-bold border-b-2 border-[#BBA168]">
                <tr>
                  <th className="p-2.5 text-right">#</th>
                  <th className="p-2.5 text-right">الموظف</th>
                  <th className="p-2.5 text-right">النوع</th>
                  <th className="p-2.5 text-right">الفترة</th>
                  <th className="p-2.5 text-right">المدة</th>
                  <th className="p-2.5 text-right">الحالة</th>
                  <th className="p-2.5 text-right">موافقة المدير / المرفق</th>
                  <th className="p-2.5 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#BBA168]/20">
                {items.map((req) => {
                  const paperState = isExpiringOrOverdue(req);
                  const canDecide = req.status === 'PENDING_HR_APPROVAL';
                  const awaitingPaper = isAwaitingPaperStatus(req.status);

                  return (
                    <tr
                      key={req.id}
                      className={`hover:bg-[#FAF7F0] ${
                        paperState === 'overdue' ? 'bg-red-50' : ''
                      }`}
                    >
                      <td className="p-2.5 font-medium">{req.id}</td>
                      <td className="p-2.5">
                        <div className="font-bold text-[#0B2E25]">
                          {req.employee_name}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                          {req.org_unit_name && <span>{req.org_unit_name}</span>}
                          {req.employee_code && (
                            <span className="font-mono text-[#9E824C]" dir="ltr">
                              {req.employee_code}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5">{req.leave_type_name_ar}</td>
                      <td className="p-2.5 font-mono">
                        {req.start_date}
                        {req.end_date !== req.start_date && ` → ${req.end_date}`}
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
                        {paperState === 'overdue' && (
                          <span className="inline-flex items-center gap-1 text-red-700 font-bold">
                            <AlertCircle className="w-4 h-4" />
                            <span>تجاوز المهلة!</span>
                          </span>
                        )}
                        {paperState === 'soon' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                            <AlertCircle className="w-4 h-4" />
                            <span>قاربت على الانتهاء</span>
                          </span>
                        )}
                        {paperState === 'ok' && (
                          <span className="text-slate-600">بانتظار الورقة</span>
                        )}
                        {req.paper_uploaded && (
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handlePreviewPaper(req.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 font-bold cursor-pointer"
                              title="معاينة المرفق في المتصفح"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>معاينة</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPaper(req.id)}
                              className="inline-flex items-center gap-1 text-[#0B2E25] hover:underline cursor-pointer"
                              title="تنزيل المرفق"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>تنزيل</span>
                            </button>
                          </div>
                        )}
                        {!req.paper_uploaded && !paperState && (
                          req.manager_reviewer_name ? (
                            <div className="text-[11px] space-y-0.5">
                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                                موافقة المدير: {req.manager_reviewer_name}
                              </span>
                              {req.manager_notes && (
                                <div className="text-slate-500 truncate max-w-[180px]" title={req.manager_notes}>
                                  {req.manager_notes}
                                </div>
                              )}
                            </div>
                          ) : req.status === 'PENDING_MANAGER_APPROVAL' ? (
                            <span className="text-amber-800 font-semibold text-[11px]">
                              بانتظار موافقة المدير
                            </span>
                          ) : (
                            <span className="text-slate-400">مسار إلكتروني</span>
                          )
                        )}
                      </td>
                      <td className="p-2.5">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => loadDetail(req.id)}
                            title="عرض التفاصيل"
                            className="p-1.5 rounded-md border border-[#BBA168]/50 hover:bg-[#F4EFE2] text-[#0B2E25] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canDecide && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setDecideRequestId(req.id);
                                  setDecideMode('approve');
                                  setDecideNotes('');
                                  setDecisionNumber('');
                                  setErrorMsg(null);
                                }}
                                title="اعتماد"
                                className="p-1.5 rounded-md border border-green-500 text-green-700 hover:bg-green-50 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDecideRequestId(req.id);
                                  setDecideMode('reject');
                                  setDecideNotes('');
                                  setDecisionNumber('');
                                  setErrorMsg(null);
                                }}
                                title="رفض"
                                className="p-1.5 rounded-md border border-red-500 text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                              {awaitingPaper && !req.paper_uploaded && (
                                <label
                                  title="رفع الورقة نيابة عن الموظف"
                                  className="p-1.5 rounded-md border border-amber-500 text-amber-700 hover:bg-amber-50 cursor-pointer"
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleUploadPaperOnBehalf(req.id, f);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ===== Detail Modal ===== */}
      {detailItem && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-2xl w-full space-y-4 max-h-[85vh] overflow-auto">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#0B2E25]">
                تفاصيل الطلب #{detailItem.id}
              </h3>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="text-slate-400 hover:text-[#0B2E25] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading ? (
              <div className="flex justify-center py-6">
                <div className="w-6 h-6 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500">الموظف: </span>
                    <span className="font-bold">{detailItem.employee_name}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">النوع: </span>
                    <span className="font-bold">{detailItem.leave_type_name_ar}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">الفترة: </span>
                    <span className="font-mono">
                      {detailItem.start_date} → {detailItem.end_date}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">المدة: </span>
                    <span className="font-bold">
                      {detailItem.duration_days} يوم ({detailItem.duration_minutes} دقيقة)
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">المصدر: </span>
                    <span>{detailItem.entry_source_label_ar || detailItem.entry_source}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">الحالة: </span>
                    <span className="font-bold">
                      {detailItem.status_label_ar || detailItem.status}
                    </span>
                  </div>
                  {detailItem.reason && (
                    <div className="col-span-2">
                      <span className="text-slate-500">السبب: </span>
                      <span>{detailItem.reason}</span>
                    </div>
                  )}
                  {detailItem.org_unit_name && (
                    <div>
                      <span className="text-slate-500">الوحدة التنظيمية: </span>
                      <span className="font-bold">{detailItem.org_unit_name}</span>
                    </div>
                  )}
                  {detailItem.manager_reviewer_name && (
                    <div>
                      <span className="text-slate-500">المدير المراجع: </span>
                      <span className="font-bold text-[#0B2E25]">
                        {detailItem.manager_reviewer_name}
                      </span>
                    </div>
                  )}
                  {detailItem.manager_notes && (
                    <div className="col-span-2">
                      <span className="text-slate-500">ملاحظات المدير: </span>
                      <span>{detailItem.manager_notes}</span>
                    </div>
                  )}
                  {detailItem.hr_notes && (
                    <div className="col-span-2">
                      <span className="text-slate-500">ملاحظات الموارد البشرية: </span>
                      <span>{detailItem.hr_notes}</span>
                    </div>
                  )}
                  {detailItem.hr_decision_number && (
                    <div>
                      <span className="text-slate-500">رقم القرار: </span>
                      <span className="font-mono">{detailItem.hr_decision_number}</span>
                    </div>
                  )}
                </div>

                {detailItem.paper_uploaded && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handlePreviewPaper(detailItem.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                      <span>معاينة الورقة المرفوعة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPaper(detailItem.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#BBA168] text-[#0B2E25] hover:bg-[#F4EFE2] text-xs font-bold cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>تنزيل الورقة المرفوعة</span>
                    </button>
                  </div>
                )}

                {/* Approval Logs */}
                <div>
                  <h4 className="text-xs font-bold text-[#0B2E25] mb-2">
                    سجل الإجراءات ({detailLogs.length})
                  </h4>
                  {detailLogs.length === 0 ? (
                    <p className="text-xs text-slate-500">لا توجد إجراءات بعد.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {detailLogs.map((log) => (
                        <li
                          key={log.id}
                          className="p-2.5 bg-[#FAF7F0] border border-[#BBA168]/30 rounded-lg text-xs"
                        >
                          <div className="flex justify-between items-center">
                            <span className="font-bold text-[#0B2E25]">
                              {log.action_type_label_ar || log.action_type}
                              {' · '}
                              {log.to_status_label_ar || log.to_status}
                            </span>
                            <span className="text-slate-500 font-mono">
                              {new Date(log.created_at).toLocaleString('ar')}
                            </span>
                          </div>
                          {log.comment && (
                            <div className="text-slate-600 mt-1">{log.comment}</div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===== Approve/Reject Modal ===== */}
      {decideRequestId && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDecide();
            }}
            className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#0B2E25]">
                {decideMode === 'approve' ? 'اعتماد الطلب' : 'رفض الطلب'} #
                {decideRequestId}
              </h3>
              <button
                type="button"
                onClick={() => setDecideRequestId(null)}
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

            {decideMode === 'approve' ? (
              <>
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                    رقم القرار (اختياري)
                  </label>
                  <input
                    type="text"
                    value={decisionNumber}
                    onChange={(e) => setDecisionNumber(e.target.value)}
                    maxLength={100}
                    className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                    ملاحظات (اختياري)
                  </label>
                  <textarea
                    value={decideNotes}
                    onChange={(e) => setDecideNotes(e.target.value)}
                    rows={2}
                    maxLength={1000}
                    className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                  سبب الرفض * (إلزامي، 3 أحرف على الأقل)
                </label>
                <textarea
                  value={decideNotes}
                  onChange={(e) => setDecideNotes(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  required
                  minLength={3}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
            )}

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setDecideRequestId(null)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={deciding}
                className={`px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50 border cursor-pointer ${
                  decideMode === 'approve'
                    ? 'bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border-[#BBA168]'
                    : 'bg-red-700 hover:bg-red-800 text-white border-red-700'
                }`}
              >
                {deciding
                  ? 'جاري التنفيذ...'
                  : decideMode === 'approve'
                    ? 'اعتماد'
                    : 'رفض'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===== HR Direct Decision Modal ===== */}
      {showHrDecision && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleSaveHrDecision}
            className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-auto"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#0B2E25]">
                تسجيل إجازة بقرار مباشر
              </h3>
              <button
                type="button"
                onClick={() => setShowHrDecision(false)}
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

            {/* Employee search */}
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                الموظف *
              </label>
              <div className="relative">
                <Search className="absolute top-2.5 right-3 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={empSearch}
                  onChange={(e) => {
                    setEmpSearch(e.target.value);
                    searchEmployees(e.target.value.trim());
                  }}
                  placeholder="ابحث بالاسم أو الرقم..."
                  className="w-full pr-9 pl-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
              {selectedEmployee ? (
                <div className="mt-2 p-2.5 bg-[#FAF7F0] border border-[#BBA168]/40 rounded-lg text-xs flex justify-between items-center">
                  <span className="font-bold text-[#0B2E25]">
                    {selectedEmployee.full_name_spaced} (#{selectedEmployee.id})
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedEmployee(null)}
                    className="text-red-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="mt-2 max-h-40 overflow-auto border border-[#BBA168]/30 rounded-xl divide-y divide-[#BBA168]/20">
                  {employees.slice(0, 15).map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => {
                        setSelectedEmployee(emp);
                        setEmpSearch(emp.full_name_spaced);
                      }}
                      className="w-full text-right px-3 py-2 text-xs hover:bg-[#FAF7F0] cursor-pointer"
                    >
                      {emp.full_name_spaced}
                      {emp.employee_code && (
                        <span className="text-slate-500 font-mono mr-2">
                          {emp.employee_code}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                  نوع الإجازة (بقرار) *
                </label>
                <select
                  value={hrLeaveType}
                  onChange={(e) => setHrLeaveType(e.target.value)}
                  required
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
                >
                  <option value="">-- اختر --</option>
                  {DECISION_LEAVE_TYPE_CODES.map((code) => (
                    <option key={code} value={code}>
                      {leaveTypeName(code)} ({code})
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-500 mt-1">
                  لا تُخصم من الرصيد السنوي.
                </p>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                  رقم القرار *
                </label>
                <input
                  type="text"
                  value={hrDecisionNumber}
                  onChange={(e) => setHrDecisionNumber(e.target.value)}
                  maxLength={100}
                  required
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                  تاريخ البداية *
                </label>
                <input
                  type="date"
                  value={hrStartDate}
                  onChange={(e) => setHrStartDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                  تاريخ النهاية *
                </label>
                <input
                  type="date"
                  value={hrEndDate}
                  onChange={(e) => setHrEndDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                السبب (اختياري)
              </label>
              <textarea
                value={hrReason}
                onChange={(e) => setHrReason(e.target.value)}
                rows={2}
                maxLength={1000}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                ملاحظات (اختياري)
              </label>
              <textarea
                value={hrNotes}
                onChange={(e) => setHrNotes(e.target.value)}
                rows={2}
                maxLength={1000}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                صورة القرار الورقي * (PNG / JPG / JPEG / PDF)
              </label>
              <input
                type="file"
                accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf"
                required
                onChange={(e) =>
                  setHrFile(e.target.files ? e.target.files[0] : null)
                }
                className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#0B2E25] file:text-[#CEB682] file:text-xs file:font-bold file:cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowHrDecision(false)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingHrDecision || !selectedEmployee || !hrFile}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {savingHrDecision ? 'جاري الحفظ...' : 'حفظ القرار'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}