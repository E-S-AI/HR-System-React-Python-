import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Briefcase,
  Plus,
  RefreshCcw,
  StopCircle,
  X,
  AlertCircle,
  CheckCircle2,
  FileUp,
  FileText,
  Download,
} from 'lucide-react';
import { extractErrorMessage, toAsciiDigits } from '../../lib/api';
import {
  endAssignment,
  renewAssignment,
  startAssignment,
  uploadEntityPdf,
  entityPdfApiPath,
  openPdfBlob,
  downloadPdfBlob,
} from '../../services/employeeFiles';
import type { AssignmentRead } from '../../types/employeeFiles';

interface AssignmentsTabProps {
  employeeId: number;
  items: AssignmentRead[];
  onChanged: () => Promise<void>;
}

type ModalMode = 'start' | 'renew' | 'end' | null;

export function AssignmentsTab({
  employeeId,
  items,
  onChanged,
}: AssignmentsTabProps) {
  const [mode, setMode] = useState<ModalMode>(null);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [durationText, setDurationText] = useState('');
  const [positionOrUnit, setPositionOrUnit] = useState('');
  const [decisionNumber, setDecisionNumber] = useState('');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const modalPdfRef = useRef<HTMLInputElement>(null);
  const [modalPdf, setModalPdf] = useState<File | null>(null);

  const currentAssignment = useMemo(
    () => items.find((a) => a.is_current) || null,
    [items]
  );

  const openModal = (nextMode: ModalMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setModalPdf(null);
    if (modalPdfRef.current) modalPdfRef.current.value = '';
    setStartDate('');
    setEndDate('');
    setDurationText(
      nextMode === 'renew' ? currentAssignment?.duration_text || '' : ''
    );
    setPositionOrUnit(
      nextMode === 'renew' ? currentAssignment?.assigned_position_or_unit || '' : ''
    );
    setDecisionNumber('');
    setNotes('');
  };

  const rowPdfRef = useRef<HTMLInputElement>(null);
  const [rowPdfTargetId, setRowPdfTargetId] = useState<number | null>(null);

  const pickRowPdf = (id: number) => {
    setRowPdfTargetId(id);
    rowPdfRef.current?.click();
  };

  const handleRowPdfPicked = async (file: File | undefined) => {
    if (!file || rowPdfTargetId === null) return;
    setErrorMsg(null);
    try {
      await uploadEntityPdf(employeeId, 'assignments', rowPdfTargetId, file);
      await onChanged();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setRowPdfTargetId(null);
      if (rowPdfRef.current) rowPdfRef.current.value = '';
    }
  };

  const handleRowPreview = async (id: number) => {
    setErrorMsg(null);
    try {
      await openPdfBlob(entityPdfApiPath(employeeId, 'assignments', id, true));
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleRowDownload = async (id: number) => {
    setErrorMsg(null);
    try {
      await downloadPdfBlob(
        entityPdfApiPath(employeeId, 'assignments', id),
        `assignment_${id}.pdf`
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!mode) return;
    setErrorMsg(null);
    setSaving(true);

    try {
      let saved: AssignmentRead;
      if (mode === 'end') {
        saved = await endAssignment(employeeId, {
          end_date: endDate,
          decision_number: toAsciiDigits(decisionNumber).trim() || null,
          notes: notes.trim() || null,
        });
      } else {
        const payload = {
          start_date: startDate,
          end_date: endDate || null,
          duration_text: durationText.trim() || null,
          assigned_position_or_unit: positionOrUnit.trim() || null,
          decision_number: toAsciiDigits(decisionNumber).trim() || null,
          notes: notes.trim() || null,
        };
        if (mode === 'start') {
          saved = await startAssignment(employeeId, payload);
        } else {
          saved = await renewAssignment(employeeId, payload);
        }
      }
      // رفع قرار PDF بعد الحفظ إن اختار المستخدم ملفاً
      if (modalPdf) {
        await uploadEntityPdf(employeeId, 'assignments', saved.id, modalPdf);
      }
      setModalPdf(null);
      if (modalPdfRef.current) modalPdfRef.current.value = '';
      setMode(null);
      await onChanged();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={rowPdfRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => handleRowPdfPicked(e.target.files?.[0])}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Briefcase className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            سجل التكليفات والمهام القيادية ({items.length})
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!currentAssignment ? (
            <button
              type="button"
              onClick={() => openModal('start')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>بدء تكليف جديد</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openModal('renew')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
              >
                <RefreshCcw className="w-3.5 h-3.5" />
                <span>تجديد التكليف الحالي</span>
              </button>
              <button
                type="button"
                onClick={() => openModal('end')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 text-xs font-bold cursor-pointer"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>إنهاء التكليف</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* بطاقة التكليف النشط إن وجد */}
      {currentAssignment && (
        <div className="p-4 rounded-2xl bg-[#FAF7F0] border-2 border-[#BBA168] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0B2E25] text-[#CEB682]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              التكليف الساري حالياً (رقم #{currentAssignment.sequence_number})
            </span>
            <p className="text-sm font-extrabold text-[#0B2E25]">
              {currentAssignment.assigned_position_or_unit || 'تكليف إداري'}
            </p>
            <p className="text-xs text-slate-600">
              من <strong dir="ltr">{currentAssignment.start_date}</strong> إلى{' '}
              <strong dir="ltr">{currentAssignment.end_date || 'غير محدد'}</strong>
              {currentAssignment.decision_number && (
                <>
                  {' '}
                  • قرار رقم:{' '}
                  <strong className="font-mono">{currentAssignment.decision_number}</strong>
                </>
              )}
            </p>
          </div>
          {currentAssignment.duration_text && (
            <span className="px-3 py-1.5 rounded-xl bg-white border border-[#BBA168]/50 text-xs font-bold text-[#0B2E25] self-start">
              المدة: {currentAssignment.duration_text}
            </span>
          )}
        </div>
      )}

      {/* جدول السجل الكامل للتكليفات */}
      {items.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-[#FAF7F0]/60 border border-[#BBA168]/40 text-xs text-slate-500 font-semibold">
          لا توجد سجلات تكليف لهذا الموظف حتى الآن.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#BBA168]/40 bg-white">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#0B2E25] text-[#CEB682]">
              <tr>
                <th className="px-4 py-3 font-bold">#</th>
                <th className="px-4 py-3 font-bold">الإجراء</th>
                <th className="px-4 py-3 font-bold">المنصب / الجهة المكلف بها</th>
                <th className="px-4 py-3 font-bold">تاريخ البدء</th>
                <th className="px-4 py-3 font-bold">تاريخ الانتهاء</th>
                <th className="px-4 py-3 font-bold">رقم القرار</th>
                <th className="px-4 py-3 font-bold">الحالة</th>
                <th className="px-4 py-3 font-bold text-center">قرار PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((a) => (
                <tr key={a.id} className="hover:bg-[#FAF7F0]/60">
                  <td className="px-4 py-3 font-mono font-bold text-slate-500">
                    {a.sequence_number}
                  </td>
                  <td className="px-4 py-3 font-bold text-[#0B2E25]">
                    {a.action_type_label_ar || a.action_type}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {a.assigned_position_or_unit || '—'}
                    {a.notes && (
                      <span className="block text-[11px] text-slate-400 mt-0.5">
                        {a.notes}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700" dir="ltr">
                    {a.start_date}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700" dir="ltr">
                    {a.end_date || '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700" dir="ltr">
                    {a.decision_number || '—'}
                  </td>
                  <td className="px-4 py-3">
                    {a.is_current ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        ساري
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                        مؤرشف
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => pickRowPdf(a.id)}
                      className="p-1.5 rounded-lg text-slate-600 hover:text-[#0B2E25] hover:bg-[#FAF7F0] cursor-pointer"
                      title={a.has_decision_pdf ? 'استبدال قرار PDF' : 'رفع قرار PDF'}
                    >
                      <FileUp className="w-3.5 h-3.5" />
                    </button>
                    {a.has_decision_pdf && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRowPreview(a.id)}
                          className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          title="معاينة PDF"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRowDownload(a.id)}
                          className="p-1.5 rounded-lg text-slate-600 hover:text-[#0B2E25] hover:bg-[#FAF7F0] cursor-pointer"
                          title="تنزيل PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* نافذة بدء / تجديد / إنهاء التكليف */}
      {mode && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <h4 className="font-bold text-sm">
                {mode === 'start'
                  ? 'بدء تكليف جديد'
                  : mode === 'renew'
                    ? 'تجديد التكليف الحالي'
                    : 'إنهاء التكليف الحالي'}
              </h4>
              <button
                type="button"
                onClick={() => setMode(null)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {mode !== 'end' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                        تاريخ البدء *
                      </label>
                      <input
                        type="date"
                        required
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                        تاريخ الانتهاء المتوقع
                      </label>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                      المنصب أو الجهة المكلف بها
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      placeholder="مثال: رئيس دائرة التخطيط والتعاون الدولي"
                      value={positionOrUnit}
                      onChange={(e) => setPositionOrUnit(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                        مدة التكليف
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        placeholder="مثال: 6 أشهر / سنة"
                        value={durationText}
                        onChange={(e) => setDurationText(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                        رقم القرار الإداري
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={100}
                        value={decisionNumber}
                        onChange={(e) =>
                          setDecisionNumber(toAsciiDigits(e.target.value))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-semibold text-right"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                      تاريخ إنهاء التكليف *
                    </label>
                    <input
                      type="date"
                      required
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                      رقم قرار الإنهاء
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={100}
                      value={decisionNumber}
                      onChange={(e) =>
                        setDecisionNumber(toAsciiDigits(e.target.value))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-semibold text-right"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  ملاحظات
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  صورة القرار (PDF فقط - اختياري)
                </label>
                <input
                  ref={modalPdfRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setModalPdf(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#0B2E25] file:text-[#CEB682] file:text-xs file:font-bold file:cursor-pointer"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setMode(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer ${
                    mode === 'end'
                      ? 'bg-red-700 hover:bg-red-800 text-white'
                      : 'bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168]'
                  }`}
                >
                  {saving ? 'جاري التنفيذ...' : 'تأكيد وحفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}