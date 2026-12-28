import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import {
  fetchLeaveRequestLogs,
  fetchTeamLeaveRequests,
  managerApproveLeaveRequest,
  managerRejectLeaveRequest,
} from '../../services/leaves';
import type {
  ApprovalLogRead,
  LeaveRequestRead,
  TeamLeaveView,
} from '../../types/leaves';

interface ManagerRequestsTabProps {
  onPendingCountChange?: (count: number) => void;
}

const VIEW_TABS: Array<{ key: TeamLeaveView; label: string }> = [
  { key: 'pending', label: 'بانتظار موافقتي' },
  { key: 'approved', label: 'تمت الموافقة' },
  { key: 'rejected', label: 'مرفوضة' },
  { key: 'all', label: 'الكل' },
];

function statusBadgeClass(status: string): string {
  if (status === 'APPROVED') return 'bg-emerald-100 text-emerald-800';
  if (status === 'PENDING_MANAGER_APPROVAL') return 'bg-amber-100 text-amber-900';
  if (status === 'PENDING_HR_APPROVAL') return 'bg-blue-100 text-blue-800';
  if (status.includes('REJECT') || status.includes('EXPIRE')) {
    return 'bg-red-100 text-red-800';
  }
  return 'bg-slate-100 text-slate-700';
}

export function ManagerRequestsTab({ onPendingCountChange }: ManagerRequestsTabProps) {
  const [view, setView] = useState<TeamLeaveView>('pending');
  const [items, setItems] = useState<LeaveRequestRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // نافذة القبول / الرفض
  const [decideItem, setDecideItem] = useState<LeaveRequestRead | null>(null);
  const [decideMode, setDecideMode] = useState<'approve' | 'reject'>('approve');
  const [decideNotes, setDecideNotes] = useState('');
  const [deciding, setDeciding] = useState(false);

  // نافذة عرض السجل والتفاصيل
  const [detailItem, setDetailItem] = useState<LeaveRequestRead | null>(null);
  const [detailLogs, setDetailLogs] = useState<ApprovalLogRead[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchTeamLeaveRequests({ view, limit: 100 });
      setItems(data);
      if (view === 'pending' && onPendingCountChange) {
        onPendingCountChange(data.length);
      } else if (onPendingCountChange) {
        const pendingData = await fetchTeamLeaveRequests({
          view: 'pending',
          limit: 100,
        }).catch(() => null);
        if (pendingData) onPendingCountChange(pendingData.length);
      }
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [view, onPendingCountChange]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openDecideModal = (item: LeaveRequestRead, mode: 'approve' | 'reject') => {
    setDecideItem(item);
    setDecideMode(mode);
    setDecideNotes('');
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleDecide = async () => {
    if (!decideItem) return;
    const cleanNotes = decideNotes.trim();
    if (decideMode === 'reject' && cleanNotes.length < 3) {
      setErrorMsg('يرجى كتابة سبب الرفض (3 أحرف على الأقل).');
      return;
    }

    setDeciding(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (decideMode === 'approve') {
        await managerApproveLeaveRequest(decideItem.id, {
          notes: cleanNotes || null,
        });
        setSuccessMsg(
          `تمت الموافقة على الطلب (#${decideItem.id}) وإحالته تلقائياً إلى الموارد البشرية للاعتماد النهائي.`
        );
      } else {
        await managerRejectLeaveRequest(decideItem.id, { notes: cleanNotes });
        setSuccessMsg(
          `تم رفض الطلب (#${decideItem.id}) وتحرير الرصيد المحجوز للموظف تلقائياً.`
        );
      }
      setDecideItem(null);
      setDecideNotes('');
      await loadData();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setDeciding(false);
    }
  };

  const openDetailModal = async (item: LeaveRequestRead) => {
    setDetailItem(item);
    setDetailLogs([]);
    setDetailLoading(true);
    try {
      const logs = await fetchLeaveRequestLogs(item.id);
      setDetailLogs(logs);
    } catch {
      setDetailLogs([]);
    } finally {
      setDetailLoading(false);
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
        <div className="p-3 rounded-xl bg-emerald-50 border-2 border-emerald-300 text-emerald-900 text-xs font-bold flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* شريط الفلاتر */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/40 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {VIEW_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setView(t.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                view === t.key
                  ? 'bg-[#0B2E25] text-[#CEB682] border border-[#BBA168]'
                  : 'bg-[#FAF7F0] text-[#0B2E25] border border-[#BBA168]/40 hover:bg-[#F4EFE2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/60 text-xs font-bold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث</span>
        </button>
      </div>

      {/* قائمة الطلبات */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/40 p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            طلبات الفريق ({items.length})
          </h3>
        </div>

        {loading ? (
          <div className="py-12 text-center">
            <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin mx-auto" />
            <p className="text-xs font-bold text-slate-500 mt-2">جاري تحميل طلبات الفريق...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Clock className="w-9 h-9 text-[#BBA168] mx-auto" />
            <p className="text-xs font-bold text-slate-500">
              {view === 'pending'
                ? 'لا توجد طلبات معلّقة بانتظار موافقتك حالياً.'
                : 'لا توجد طلبات ضمن هذا التصنيف.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-[#F4EFE2] text-[#0B2E25] font-bold border-b-2 border-[#BBA168]">
                <tr>
                  <th className="p-2.5">#</th>
                  <th className="p-2.5">الموظف والوحدة</th>
                  <th className="p-2.5">النوع</th>
                  <th className="p-2.5">التاريخ والوقت</th>
                  <th className="p-2.5">المدة</th>
                  <th className="p-2.5">السبب</th>
                  <th className="p-2.5">الحالة</th>
                  <th className="p-2.5 text-center">القرار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#BBA168]/20">
                {items.map((req) => {
                  const isPendingMe = req.status === 'PENDING_MANAGER_APPROVAL';
                  return (
                    <tr key={req.id} className="hover:bg-[#FAF7F0]">
                      <td className="p-2.5 font-mono font-bold text-slate-600">{req.id}</td>
                      <td className="p-2.5">
                        <div className="font-bold text-[#0B2E25]">{req.employee_name}</div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                          {req.org_unit_name && <span>{req.org_unit_name}</span>}
                          {req.employee_code && (
                            <span className="font-mono text-[#9E824C]" dir="ltr">
                              ({req.employee_code})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5 font-bold text-[#0B2E25]">
                        {req.leave_type_name_ar}
                      </td>
                      <td className="p-2.5 font-mono" dir="ltr">
                        <div>
                          {req.start_date}
                          {req.end_date !== req.start_date ? ` → ${req.end_date}` : ''}
                        </div>
                        {(req.leave_type_code === 'HOURLY' ||
                          req.leave_type_code === 'MISSION') && (
                          <div className="text-[11px] text-slate-500">
                            {req.start_time.slice(0, 5)} – {req.end_time.slice(0, 5)}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        {req.leave_type_code === 'HOURLY'
                          ? `${req.duration_minutes} دقيقة`
                          : `${req.duration_days} يوم`}
                      </td>
                      <td className="p-2.5 max-w-[200px] truncate text-slate-600" title={req.reason || ''}>
                        {req.reason || '—'}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`inline-block px-2 py-1 rounded-md text-[11px] font-bold ${statusBadgeClass(
                            req.status
                          )}`}
                        >
                          {req.status_label_ar || req.status}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openDetailModal(req)}
                            title="عرض التفاصيل والسجل"
                            className="p-1.5 rounded-lg border border-[#BBA168]/50 hover:bg-[#F4EFE2] text-[#0B2E25] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {isPendingMe && (
                            <>
                              <button
                                type="button"
                                onClick={() => openDecideModal(req, 'approve')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>قبول</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openDecideModal(req, 'reject')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>رفض</span>
                              </button>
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

      {/* نافذة القبول / الرفض */}
      {decideItem && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-md shadow-2xl overflow-hidden">
            <div
              className={`px-5 py-4 flex items-center justify-between text-white ${
                decideMode === 'approve' ? 'bg-[#0B2E25]' : 'bg-red-800'
              }`}
            >
              <h3 className="text-sm font-extrabold">
                {decideMode === 'approve'
                  ? `قبول الطلب #${decideItem.id}`
                  : `رفض الطلب #${decideItem.id}`}
              </h3>
              <button
                type="button"
                onClick={() => setDecideItem(null)}
                className="hover:opacity-80 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40 text-xs space-y-1">
                <div>
                  <span className="text-slate-500">الموظف: </span>
                  <strong className="text-[#0B2E25]">{decideItem.employee_name}</strong>
                </div>
                <div>
                  <span className="text-slate-500">الطلب: </span>
                  <strong className="text-[#0B2E25]">{decideItem.leave_type_name_ar}</strong>
                  {' — '}
                  <span className="font-mono" dir="ltr">
                    {decideItem.start_date}
                    {decideItem.end_date !== decideItem.start_date
                      ? ` → ${decideItem.end_date}`
                      : ''}
                  </span>
                </div>
                {decideItem.reason && (
                  <div>
                    <span className="text-slate-500">السبب: </span>
                    <span>{decideItem.reason}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                  {decideMode === 'approve'
                    ? 'ملاحظة المدير (اختياري)'
                    : 'سبب الرفض * (إلزامي — 3 أحرف على الأقل)'}
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={decideNotes}
                  onChange={(e) => setDecideNotes(e.target.value)}
                  placeholder={
                    decideMode === 'approve'
                      ? 'أي ملاحظة تود إرفاقها للموارد البشرية...'
                      : 'اكتب سبب رفض الطلب بوضوح...'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs"
                />
              </div>

              {decideMode === 'approve' && (
                <p className="text-[11px] text-slate-500">
                  عند التأكيد سيُحال الطلب مباشرةً إلى الموارد البشرية (المركزية أو الفرعية حسب الموظف) للاعتماد النهائي.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDecideItem(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={deciding}
                  onClick={handleDecide}
                  className={`px-5 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50 cursor-pointer ${
                    decideMode === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {deciding
                    ? 'جاري التنفيذ...'
                    : decideMode === 'approve'
                      ? 'تأكيد القبول والإحالة لـ HR'
                      : 'تأكيد الرفض'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* نافذة التفاصيل وسجل الموافقات */}
      {detailItem && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-lg shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <h3 className="text-sm font-extrabold">تفاصيل الطلب #{detailItem.id}</h3>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3 bg-[#FAF7F0] p-3.5 rounded-xl border border-[#BBA168]/40">
                <div>
                  <span className="text-slate-500">الموظف: </span>
                  <strong className="text-[#0B2E25]">{detailItem.employee_name}</strong>
                </div>
                <div>
                  <span className="text-slate-500">الوحدة: </span>
                  <strong className="text-[#0B2E25]">{detailItem.org_unit_name || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">النوع: </span>
                  <strong>{detailItem.leave_type_name_ar}</strong>
                </div>
                <div>
                  <span className="text-slate-500">الحالة: </span>
                  <strong>{detailItem.status_label_ar || detailItem.status}</strong>
                </div>
                <div>
                  <span className="text-slate-500">الفترة: </span>
                  <span className="font-mono" dir="ltr">
                    {detailItem.start_date} → {detailItem.end_date}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">الوقت: </span>
                  <span className="font-mono" dir="ltr">
                    {detailItem.start_time.slice(0, 5)} – {detailItem.end_time.slice(0, 5)}
                  </span>
                </div>
                {detailItem.reason && (
                  <div className="col-span-2">
                    <span className="text-slate-500">سبب الطلب: </span>
                    <span>{detailItem.reason}</span>
                  </div>
                )}
                {detailItem.manager_notes && (
                  <div className="col-span-2">
                    <span className="text-slate-500">ملاحظة المدير: </span>
                    <span>{detailItem.manager_notes}</span>
                  </div>
                )}
                {detailItem.hr_notes && (
                  <div className="col-span-2">
                    <span className="text-slate-500">ملاحظة الموارد البشرية: </span>
                    <span>{detailItem.hr_notes}</span>
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-bold text-[#0B2E25] mb-2">
                  مسار الموافقات ({detailLogs.length})
                </h4>
                {detailLoading ? (
                  <p className="text-slate-400">جاري تحميل السجل...</p>
                ) : detailLogs.length === 0 ? (
                  <p className="text-slate-400">لا توجد حركات مسجلة.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {detailLogs.map((log) => (
                      <li
                        key={log.id}
                        className="p-2.5 rounded-lg bg-[#FAF7F0] border border-[#BBA168]/30"
                      >
                        <div className="flex justify-between items-center gap-2">
                          <span className="font-bold text-[#0B2E25]">
                            {log.action_type_label_ar || log.action_type} ·{' '}
                            {log.to_status_label_ar || log.to_status}
                          </span>
                          <span className="text-[11px] text-slate-500 font-mono">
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
