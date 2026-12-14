import { useRef, useState, type FormEvent } from 'react';
import {
  GraduationCap,
  Plus,
  Pencil,
  Trash2,
  Award,
  X,
  AlertCircle,
  FileUp,
  FileText,
  Download,
} from 'lucide-react';
import { extractErrorMessage, toAsciiDigits } from '../../lib/api';
import {
  addQualification,
  deleteQualification,
  patchQualification,
  uploadEntityPdf,
  entityPdfApiPath,
  openPdfBlob,
  downloadPdfBlob,
} from '../../services/employeeFiles';
import type { QualificationRead } from '../../types/employee';


interface QualificationsTabProps {
  employeeId: number;
  items: QualificationRead[];
  onChanged: () => Promise<void>;
}

export function QualificationsTab({
  employeeId,
  items,
  onChanged,
}: QualificationsTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<QualificationRead | null>(null);

  const [level, setLevel] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [institution, setInstitution] = useState('');
  const [gradYear, setGradYear] = useState('');
  const [isHiring, setIsHiring] = useState(false);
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
      await openPdfBlob(entityPdfApiPath(employeeId, 'qualifications', id, true));
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleDownload = async (id: number) => {
    setErrorMsg(null);
    try {
      await downloadPdfBlob(
        entityPdfApiPath(employeeId, 'qualifications', id),
        `qualification_${id}.pdf`
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handlePdfPicked = async (file: File | undefined) => {
    if (!file || pdfTargetId === null) return;
    setErrorMsg(null);
    try {
      await uploadEntityPdf(employeeId, 'qualifications', pdfTargetId, file);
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
    setLevel('');
    setSpecialization('');
    setInstitution('');
    setGradYear('');
    setIsHiring(false);
    setNotes('');
    setModalPdf(null);
    if (modalPdfRef.current) modalPdfRef.current.value = '';
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (q: QualificationRead) => {
    setEditing(q);
    setLevel(q.qualification_level);
    setSpecialization(q.specialization || '');
    setInstitution(q.issuing_institution || '');
    setGradYear(q.graduation_year || '');
    setIsHiring(q.is_hiring_qualification);
    setNotes(q.notes || '');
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
        qualification_level: level.trim(),
        specialization: specialization.trim() || null,
        issuing_institution: institution.trim() || null,
        graduation_year: toAsciiDigits(gradYear).trim() || null,
        is_hiring_qualification: isHiring,
        notes: notes.trim() || null,
      };
      let savedId: number;
      if (editing) {
        await patchQualification(employeeId, editing.id, payload);
        savedId = editing.id;
      } else {
        const created = await addQualification(employeeId, payload);
        savedId = created.id;
      }
      // رفع صورة الشهادة بعد الحفظ إذا اختار المستخدم ملفاً في النافذة
      if (modalPdf) {
        await uploadEntityPdf(employeeId, 'qualifications', savedId, modalPdf);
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

  const handleDelete = async (q: QualificationRead) => {
    if (!window.confirm(`هل تريد حذف المؤهل (${q.qualification_level})؟`)) return;
    try {
      await deleteQualification(employeeId, q.id);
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
          <GraduationCap className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            الشهادات والمؤهلات العلمية ({items.length})
          </h3>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة مؤهل علمي</span>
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
          لا توجد مؤهلات علمية مسجلة لهذا الموظف بعد.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((q) => (
            <div
              key={q.id}
              className={`p-4 rounded-2xl border bg-white space-y-2 ${
                q.is_hiring_qualification
                  ? 'border-[#BBA168] ring-1 ring-[#BBA168]/40'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-extrabold text-sm text-[#0B2E25]">
                      {q.qualification_level}
                    </h4>
                    {q.is_hiring_qualification && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0B2E25] text-[#CEB682] border border-[#BBA168]">
                        <Award className="w-3 h-3" />
                        مؤهل التعيين
                      </span>
                    )}
                  </div>
                  {q.specialization && (
                    <p className="text-xs font-bold text-[#9E824C] mt-0.5">
                      الاختصاص: {q.specialization}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => pickPdf(q.id)}
                    className="p-1.5 rounded-lg text-slate-600 hover:text-[#0B2E25] hover:bg-[#FAF7F0] cursor-pointer"
                    title={q.has_certificate_pdf ? 'استبدال صورة الشهادة (PDF)' : 'رفع صورة الشهادة (PDF)'}
                  >
                    <FileUp className="w-3.5 h-3.5" />
                  </button>
                  {q.has_certificate_pdf && (
                    <>
                      <button
                        type="button"
                        onClick={() => handlePreview(q.id)}
                        className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                        title="معاينة PDF"
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(q.id)}
                        className="p-1.5 rounded-lg text-slate-600 hover:text-[#0B2E25] hover:bg-[#FAF7F0] cursor-pointer"
                        title="تنزيل PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(q)}
                    className="p-1.5 rounded-lg text-slate-600 hover:text-[#0B2E25] hover:bg-[#FAF7F0] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(q)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  الجهة المانحة: <strong>{q.issuing_institution || '—'}</strong>
                </span>
                <span>
                  سنة التخرج:{' '}
                  <strong className="font-mono" dir="ltr">
                    {q.graduation_year || '—'}
                  </strong>
                </span>
              </div>
              {q.notes && (
                <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                  {q.notes}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* نافذة إضافة / تعديل مؤهل */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <h4 className="font-bold text-sm">
                {editing ? 'تعديل المؤهل العلمي' : 'إضافة مؤهل علمي جديد'}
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
                  الشهادة / المستوى العلمي *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  placeholder="مثال: إجازة جامعية، ماجستير، معهد تقاني..."
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    الاختصاص
                  </label>
                  <input
                    type="text"
                    maxLength={150}
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    سنة التخرج
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={20}
                    placeholder="2020"
                    value={gradYear}
                    onChange={(e) => setGradYear(toAsciiDigits(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-semibold text-right"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  الجامعة / الجهة المانحة
                </label>
                <input
                  type="text"
                  maxLength={150}
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                />
              </div>

              <label className="flex items-center gap-2 p-3 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isHiring}
                  onChange={(e) => setIsHiring(e.target.checked)}
                  className="w-4 h-4 accent-[#0B2E25]"
                />
                <span className="text-xs font-bold text-[#0B2E25]">
                  اعتماد هذه الشهادة كمؤهل التعيين الرئيسي
                </span>
              </label>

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
                  صورة الشهادة (PDF فقط - اختياري)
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
                  {saving ? 'جاري الحفظ...' : 'حفظ المؤهل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}