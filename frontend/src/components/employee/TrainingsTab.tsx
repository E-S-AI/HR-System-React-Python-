import { useRef, useState, type FormEvent } from 'react';
import { BookOpen, Plus, Pencil, Trash2, X, AlertCircle, FileUp, FileText, Download } from 'lucide-react';
import { extractErrorMessage, toAsciiDigits } from '../../lib/api';
import {
  addTraining,
  deleteTraining,
  patchTraining,
  uploadEntityPdf,
  entityPdfApiPath,
  openPdfBlob,
  downloadPdfBlob,
} from '../../services/employeeFiles';
import type { TrainingRead } from '../../types/employee';

interface TrainingsTabProps {
  employeeId: number;
  items: TrainingRead[];
  onChanged: () => Promise<void>;
}

export function TrainingsTab({
  employeeId,
  items,
  onChanged,
}: TrainingsTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TrainingRead | null>(null);

  const [courseName, setCourseName] = useState('');
  const [provider, setProvider] = useState('');
  const [courseDate, setCourseDate] = useState('');
  const [durationText, setDurationText] = useState('');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const [pdfTargetId, setPdfTargetId] = useState<number | null>(null);
  const modalPdfRef = useRef<HTMLInputElement>(null);
  const [modalPdf, setModalPdf] = useState<File | null>(null);

  const handlePreview = async (id: number) => {
    setErrorMsg(null);
    try {
      await openPdfBlob(entityPdfApiPath(employeeId, 'trainings', id, true));
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleDownload = async (id: number) => {
    setErrorMsg(null);
    try {
      await downloadPdfBlob(
        entityPdfApiPath(employeeId, 'trainings', id),
        `training_${id}.pdf`
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handlePdfPicked = async (file: File | undefined) => {
    if (!file || pdfTargetId === null) return;
    setErrorMsg(null);
    try {
      await uploadEntityPdf(employeeId, 'trainings', pdfTargetId, file);
      await onChanged();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setPdfTargetId(null);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const pickPdf = (id: number) => {
    setPdfTargetId(id);
    pdfInputRef.current?.click();
  };

  const openAdd = () => {
    setEditing(null);
    setCourseName('');
    setProvider('');
    setCourseDate('');
    setDurationText('');
    setNotes('');
    setModalPdf(null);
    if (modalPdfRef.current) modalPdfRef.current.value = '';
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (t: TrainingRead) => {
    setEditing(t);
    setCourseName(t.course_name);
    setProvider(t.training_provider || '');
    setCourseDate(t.course_date || '');
    setDurationText(t.duration_text || '');
    setNotes(t.notes || '');
    setModalPdf(null);
    if (modalPdfRef.current) modalPdfRef.current.value = '';
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        course_name: courseName.trim(),
        training_provider: provider.trim() || null,
        course_date: toAsciiDigits(courseDate).trim() || null,
        duration_text: durationText.trim() || null,
        notes: notes.trim() || null,
      };
      if (editing) {
        await patchTraining(employeeId, editing.id, payload);
        if (modalPdf) {
          await uploadEntityPdf(employeeId, 'trainings', editing.id, modalPdf);
        }
      } else {
        const created = await addTraining(employeeId, payload);
        if (modalPdf) {
          await uploadEntityPdf(employeeId, 'trainings', created.id, modalPdf);
        }
      }
      setModalPdf(null);
      if (modalPdfRef.current) modalPdfRef.current.value = '';
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (t: TrainingRead) => {
    if (!window.confirm(`هل تريد حذف الدورة (${t.course_name})؟`)) return;
    try {
      await deleteTraining(employeeId, t.id);
      await onChanged();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => handlePdfPicked(e.target.files?.[0])}
      />
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            الدورات التدريبية والتأهيل ({items.length})
          </h3>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة دورة تدريبية</span>
        </button>
      </div>

      {errorMsg && !modalOpen && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-[#FAF7F0]/60 border border-[#BBA168]/40 text-xs text-slate-500 font-semibold">
          لا توجد دورات تدريبية مسجلة لهذا الموظف بعد.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#BBA168]/40 bg-white">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#0B2E25] text-[#CEB682]">
              <tr>
                <th className="px-4 py-3 font-bold">اسم الدورة</th>
                <th className="px-4 py-3 font-bold">الجهة المنفذة</th>
                <th className="px-4 py-3 font-bold">التاريخ</th>
                <th className="px-4 py-3 font-bold">المدة</th>
                <th className="px-4 py-3 font-bold">ملاحظات</th>
                <th className="px-4 py-3 font-bold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((t) => (
                <tr key={t.id} className="hover:bg-[#FAF7F0]/60">
                  <td className="px-4 py-3 font-bold text-[#0B2E25]">{t.course_name}</td>
                  <td className="px-4 py-3 text-slate-700">{t.training_provider || '—'}</td>
                  <td className="px-4 py-3 font-mono text-slate-600" dir="ltr">
                    {t.course_date || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{t.duration_text || '—'}</td>
                  <td className="px-4 py-3 text-slate-500 max-w-xs truncate">
                    {t.notes || '—'}
                  </td>
                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => pickPdf(t.id)}
                      className="p-1.5 rounded-lg text-slate-600 hover:text-[#0B2E25] hover:bg-[#FAF7F0] cursor-pointer"
                      title={t.has_certificate_pdf ? 'استبدال شهادة الدورة (PDF)' : 'رفع شهادة الدورة (PDF)'}
                    >
                      <FileUp className="w-3.5 h-3.5" />
                    </button>
                    {t.has_certificate_pdf && (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePreview(t.id)}
                          className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          title="معاينة PDF"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(t.id)}
                          className="p-1.5 rounded-lg text-slate-600 hover:text-[#0B2E25] hover:bg-[#FAF7F0] cursor-pointer"
                          title="تنزيل PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(t)}
                      className="p-1.5 rounded-lg text-slate-600 hover:text-[#0B2E25] hover:bg-[#FAF7F0] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(t)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <h4 className="font-bold text-sm">
                {editing ? 'تعديل الدورة التدريبية' : 'إضافة دورة تدريبية جديدة'}
              </h4>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  اسم الدورة التدريبية *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  الجهة المنفذة / المعهد
                </label>
                <input
                  type="text"
                  maxLength={150}
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    تاريخ الدورة
                  </label>
                  <input
                    type="text"
                    maxLength={50}
                    placeholder="مثال: 2025-05 أو 2025/05/10"
                    value={courseDate}
                    onChange={(e) => setCourseDate(toAsciiDigits(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    المدة
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    placeholder="مثال: 20 ساعة / أسبوعان"
                    value={durationText}
                    onChange={(e) => setDurationText(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  ملاحظات
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  شهادة الدورة (PDF فقط - اختياري)
                </label>
                <input
                  ref={modalPdfRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setModalPdf(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#0B2E25] file:text-[#CEB682] file:text-xs file:font-bold file:cursor-pointer"
                />
                {editing?.has_certificate_pdf && !modalPdf && (
                  <p className="text-[10px] text-slate-500 mt-1">
                    يوجد ملف PDF مرفوع مسبقاً؛ اختيار ملف جديد سيستبدله.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0B2E25] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ الدورة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}