import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import {
  deleteLeaveFormTemplate,
  downloadLeaveFormTemplate,
  extractBlobError,
  fetchLeaveFormTemplates,
  uploadLeaveFormTemplates,
} from '../../services/leaves';
import type { LeaveFormRead } from '../../types/leaves';
import { useAuth } from '../../context/AuthContext';

export function LeaveFormsTab() {
  const { hasRole } = useAuth();
  const canManage = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR');

  const [templates, setTemplates] = useState<LeaveFormRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showUpload, setShowUpload] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [pageMap, setPageMap] = useState('');
  const [uploading, setUploading] = useState(false);

  const [deletingCode, setDeletingCode] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLeaveFormTemplates();
      setTemplates(data);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const handleDownload = async (code: string) => {
    setErrorMsg(null);
    try {
      await downloadLeaveFormTemplate(code);
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    }
  };

  const handleDelete = async (code: string) => {
    if (!confirm('هل أنت متأكد من حذف هذا النموذج؟')) return;
    setDeletingCode(code);
    setErrorMsg(null);
    try {
      await deleteLeaveFormTemplate(code);
      setSuccessMsg('تم حذف النموذج بنجاح.');
      await loadTemplates();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setDeletingCode(null);
    }
  };

  const handleUpload = async () => {
    if (!uploadFile) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const items = await uploadLeaveFormTemplates(uploadFile, pageMap || undefined);
      setShowUpload(false);
      setUploadFile(null);
      setPageMap('');
      setSuccessMsg(`تم رفع وتقسيم ${items.length} نموذج بنجاح.`);
      await loadTemplates();
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    } finally {
      setUploading(false);
    }
  };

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

      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            النماذج الورقية الرسمية ({templates.length})
          </h3>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setShowUpload(true);
              setUploadFile(null);
              setPageMap('');
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold"
          >
            <Upload className="w-4 h-4" />
            <span>رفع وتقسيم نماذج PDF</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
        </div>
      ) : templates.length === 0 ? (
        <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-8 text-center text-xs text-slate-500 shadow-sm">
          لا توجد نماذج بعد.
          {canManage && ' استخدم زر "رفع وتقسيم نماذج PDF" أعلاه.'}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl) => (
            <div
              key={tpl.code}
              className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-4 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-extrabold text-[#0B2E25]">
                    {tpl.name_ar}
                  </div>
                  <div className="text-xs font-mono text-slate-500 mt-0.5">
                    {tpl.code}
                  </div>
                </div>
                <span
                  className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    tpl.allow_employee_request
                      ? 'bg-green-100 text-green-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tpl.allow_employee_request ? 'طلب الموظف' : 'بقرار HR'}
                </span>
              </div>

              <div className="text-xs text-slate-500">
                {tpl.has_template ? (
                  <span className="text-green-700 font-bold">✓ نموذج متاح</span>
                ) : (
                  <span className="text-amber-700 font-bold">✗ لا يوجد نموذج مرفوع</span>
                )}
                {tpl.updated_at && (
                  <span className="block mt-1">
                    آخر تحديث: {new Date(tpl.updated_at).toLocaleDateString('ar')}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {tpl.has_template && (
                  <button
                    type="button"
                    onClick={() => handleDownload(tpl.code)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] text-xs font-bold border border-[#BBA168]"
                  >
                    <Download className="w-4 h-4" />
                    <span>تحميل PDF</span>
                  </button>
                )}
                {canManage && tpl.has_template && (
                  <button
                    type="button"
                    onClick={() => handleDelete(tpl.code)}
                    disabled={deletingCode === tpl.code}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500 text-red-700 hover:bg-red-50 text-xs font-bold disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>حذف</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ===== Upload Modal ===== */}
      {showUpload && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#0B2E25]">
                رفع وتقسيم نماذج PDF
              </h3>
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                className="text-slate-400 hover:text-[#0B2E25]"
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
                ملف PDF متعدد الصفحات *
              </label>
              <input
                type="file"
                accept=".pdf"
                onChange={(e) =>
                  setUploadFile(e.target.files ? e.target.files[0] : null)
                }
                className="w-full text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                خريطة الصفحات (اختياري)
              </label>
              <input
                type="text"
                value={pageMap}
                onChange={(e) => setPageMap(e.target.value)}
                placeholder="مثال: HOURLY=1,ADMIN=2,MISSION=3,UNPAID=4"
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                dir="ltr"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                صيغة: CODE=رقم_الصفحة مفصولة بفواصل. إذا تُركت فارغة يستخدم الخادم الترتيب الافتراضي.
              </p>
            </div>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleUpload}
                disabled={!uploadFile || uploading}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50"
              >
                {uploading ? 'جاري الرفع...' : 'رفع وتقسيم'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
