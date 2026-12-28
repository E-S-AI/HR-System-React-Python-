import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpenText,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Megaphone,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../lib/api';
import {
  createDocument,
  deleteDocument,
  downloadDocumentPdf,
  fetchDocuments,
  openDocumentPdf,
  type DocumentCategory,
  type HrDocumentRead,
} from '../services/documents';
import { fetchGovernorates } from '../services/lookups';
import type { Governorate } from '../types/org';

export function DocumentsPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR');

  const [activeTab, setActiveTab] = useState<DocumentCategory>('POLICY');
  const [search, setSearch] = useState('');
  const [docs, setDocs] = useState<HrDocumentRead[]>([]);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // نافذة الإضافة (للإدارة المركزية فقط)
  const [showModal, setShowModal] = useState(false);
  const [category, setCategory] = useState<DocumentCategory>('POLICY');
  const [title, setTitle] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [summary, setSummary] = useState('');
  const [targetGov, setTargetGov] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const loadDocs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchDocuments({
        category: activeTab,
        search: search.trim() || undefined,
      });
      setDocs(data);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [activeTab, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDocs();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadDocs]);

  useEffect(() => {
    if (canManage) {
      fetchGovernorates()
        .then(setGovernorates)
        .catch(() => {});
    }
  }, [canManage]);

  const openCreateModal = () => {
    setCategory(activeTab);
    setTitle('');
    setDocNumber('');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setSummary('');
    setTargetGov('');
    setIsPinned(false);
    setFile(null);
    setErrorMsg(null);
    setShowModal(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await createDocument({
        category,
        title: title.trim(),
        document_number: docNumber.trim() || undefined,
        issue_date: issueDate || undefined,
        summary: summary.trim() || undefined,
        target_governorate_code: targetGov || undefined,
        is_pinned: isPinned,
        file,
      });
      setShowModal(false);
      setSuccessMsg('تم نشر الوثيقة بنجاح.');
      if (category !== activeTab) {
        setActiveTab(category);
      } else {
        await loadDocs();
      }
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (doc: HrDocumentRead) => {
    if (!confirm(`هل أنت متأكد من حذف «${doc.title}»؟`)) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await deleteDocument(doc.id);
      setSuccessMsg('تم حذف الوثيقة.');
      await loadDocs();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    }
  };

  const handlePreview = async (docId: number) => {
    setErrorMsg(null);
    try {
      await openDocumentPdf(docId);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    }
  };

  const handleDownload = async (doc: HrDocumentRead) => {
    setErrorMsg(null);
    try {
      await downloadDocumentPdf(doc.id, doc.original_filename);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3 border-b-2 border-[#BBA168] pb-3">
        <div className="flex items-center gap-3">
          <BookOpenText className="w-7 h-7 text-[#9E824C]" />
          <div>
            <h1 className="text-2xl font-extrabold text-[#0B2E25]">
              السياسات والإجراءات والقرارات والتعاميم
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              الأدلة التنظيمية المعتمدة، إجراءات العمل، والتعاميم الرسمية الصادرة عن الوزارة.
            </p>
          </div>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>نشر وثيقة / تعميم جديد</span>
          </button>
        )}
      </div>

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

      {/* التبويبات + البحث */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('POLICY')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              activeTab === 'POLICY'
                ? 'bg-[#0B2E25] text-[#CEB682] border border-[#BBA168]'
                : 'bg-white text-[#0B2E25] border border-[#BBA168]/40 hover:bg-[#FAF7F0]'
            }`}
          >
            <BookOpenText className="w-4 h-4" />
            <span>السياسات والإجراءات</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('CIRCULAR')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              activeTab === 'CIRCULAR'
                ? 'bg-[#0B2E25] text-[#CEB682] border border-[#BBA168]'
                : 'bg-white text-[#0B2E25] border border-[#BBA168]/40 hover:bg-[#FAF7F0]'
            }`}
          >
            <Megaphone className="w-4 h-4" />
            <span>القرارات والتعاميم</span>
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#9E824C] absolute right-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالعنوان أو رقم القرار..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-[#BBA168]/50 bg-white text-xs focus:border-[#0B2E25] focus:outline-none"
          />
        </div>
      </div>

      {/* قائمة الوثائق */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-[#BBA168]/40 p-12 text-center">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-500 mt-2">جاري تحميل الوثائق...</p>
        </div>
      ) : docs.length === 0 ? (
        <div className="bg-white rounded-2xl border-2 border-[#BBA168]/40 p-12 text-center space-y-2">
          <FileText className="w-10 h-10 text-[#BBA168] mx-auto" />
          <p className="text-sm font-bold text-[#0B2E25]">
            {activeTab === 'POLICY'
              ? 'لا توجد سياسات أو إجراءات منشورة حالياً.'
              : 'لا توجد قرارات أو تعاميم منشورة حالياً.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className={`bg-white rounded-2xl border-2 p-5 shadow-xs flex flex-col justify-between gap-4 ${
                doc.is_pinned ? 'border-[#BBA168] bg-[#FAF7F0]/50' : 'border-[#BBA168]/35'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {doc.is_pinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold">
                        <Pin className="w-3 h-3" />
                        مثبّت
                      </span>
                    )}
                    {doc.document_number && (
                      <span className="px-2 py-0.5 rounded-md bg-[#0B2E25] text-[#CEB682] text-[10px] font-bold font-mono">
                        رقم: {doc.document_number}
                      </span>
                    )}
                    {doc.issue_date && (
                      <span className="text-[11px] text-slate-500 font-mono" dir="ltr">
                        {doc.issue_date}
                      </span>
                    )}
                  </div>

                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      title="حذف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <h3 className="text-sm font-extrabold text-[#0B2E25] leading-snug">
                  {doc.title}
                </h3>

                {doc.summary && (
                  <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                    {doc.summary}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#BBA168]/25 flex-wrap gap-2">
                <span className="text-[11px] text-slate-500">
                  {doc.target_governorate_code
                    ? `موجّه لفرعية: ${doc.target_governorate_code}`
                    : 'معمّم على جميع العاملين'}
                </span>

                {doc.has_file ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePreview(doc.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/60 text-xs font-bold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>عرض PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(doc)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] text-xs font-bold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تحميل</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">نص فقط (بلا مرفق PDF)</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* نافذة نشر وثيقة جديدة */}
      {showModal && canManage && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <h3 className="text-sm font-extrabold">نشر سياسة أو قرار / تعميم جديد</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    التصنيف *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                  >
                    <option value="POLICY">السياسات والإجراءات</option>
                    <option value="CIRCULAR">القرارات والتعاميم</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    رقم القرار / التعميم (اختياري)
                  </label>
                  <input
                    type="text"
                    value={docNumber}
                    onChange={(e) => setDocNumber(e.target.value)}
                    placeholder="مثال: 2026/145"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  العنوان *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={300}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: تعميم تعديل ساعات الدوام الرسمي إلى 8 ساعات..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    تاريخ الإصدار
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    الجهة المستهدفة
                  </label>
                  <select
                    value={targetGov}
                    onChange={(e) => setTargetGov(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="">جميع العاملين بالوزارة والفرعيات</option>
                    {governorates.map((g) => (
                      <option key={g.code} value={g.code}>
                        {g.name_ar} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  ملخص أو نص التعميم / السياسة
                </label>
                <textarea
                  rows={4}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="اكتب ملخصاً واضحاً يظهر للموظف مباشرة..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  مرفق PDF رسمي (اختياري — حتى 15MB)
                </label>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 file:ml-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#0B2E25] file:text-[#CEB682] file:text-xs file:font-bold file:cursor-pointer"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-[#0B2E25] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="accent-[#0B2E25]"
                />
                <span>تثبيت في أعلى القائمة</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'جاري النشر...' : 'حفظ ونشر'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}