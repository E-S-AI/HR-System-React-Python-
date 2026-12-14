import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Eye,
  Play,
  FileWarning,
  Layers,
} from 'lucide-react';
import { extractErrorMessage, toAsciiDigits } from '../../lib/api';
import {
  commitImportJob,
  downloadEmployeeTemplate,
  downloadImportErrorsXlsx,
  extractBlobError,
  fetchImportJobErrors,
  fetchImportJobs,
  uploadEmployeesImport,
} from '../../services/importsExports';
import type { ImportErrorRead, ImportJobRead } from '../../types/importsExports';

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'COMMITTED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'FAILED':
      return 'bg-red-50 text-red-700 border-red-200';
    default:
      return 'bg-amber-50 text-amber-900 border-amber-300';
  }
}

export function ImportTab() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sheetName, setSheetName] = useState('');
  const [headerRow, setHeaderRow] = useState('1');
  const [uploading, setUploading] = useState(false);
  const [downloadingTpl, setDownloadingTpl] = useState(false);

  const [jobs, setJobs] = useState<ImportJobRead[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);

  const [activeJob, setActiveJob] = useState<ImportJobRead | null>(null);
  const [jobErrors, setJobErrors] = useState<ImportErrorRead[]>([]);
  const [loadingErrors, setLoadingErrors] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [downloadingErrors, setDownloadingErrors] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const list = await fetchImportJobs();
      setJobs(list);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleDownloadTemplate = async (format: 'xlsx' | 'csv') => {
    setErrorMsg(null);
    setDownloadingTpl(true);
    try {
      await downloadEmployeeTemplate(format);
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    } finally {
      setDownloadingTpl(false);
    }
  };

  const handleUploadPreview = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg('يرجى اختيار ملف Excel (.xlsx) أو CSV أولاً');
      return;
    }
    const parsedRow = Math.min(50, Math.max(1, Number(toAsciiDigits(headerRow)) || 1));
    setErrorMsg(null);
    setSuccessMsg(null);
    setUploading(true);
    try {
      const preview = await uploadEmployeesImport(
        selectedFile,
        sheetName.trim() || undefined,
        parsedRow
      );
      setActiveJob(preview);
      setJobErrors(preview.sample_errors || []);
      setSelectedFile(null);
      setSuccessMsg(
        `تم تحليل الملف (${preview.original_file_name}) بنجاح. راجع الملخص أدناه ثم اضغط «اعتماد الاستيراد».`
      );
      await loadJobs();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setUploading(false);
    }
  };

  const handleInspectJob = async (job: ImportJobRead) => {
    setActiveJob(job);
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoadingErrors(true);
    try {
      const errs = await fetchImportJobErrors(job.id, 0, 100);
      setJobErrors(errs);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
      setJobErrors([]);
    } finally {
      setLoadingErrors(false);
    }
  };

  const handleCommit = async () => {
    if (!activeJob) return;
    const validTotal = activeJob.valid_new_rows + activeJob.valid_update_rows;
    const confirmText =
      activeJob.error_rows > 0
        ? `يوجد ${activeJob.error_rows} صف يحتوي أخطاء (سيتم تجاوزها) و ${validTotal} صف صالح للإدخال/التحديث. هل تريد اعتماد الاستيراد الآن؟`
        : `سيتم اعتماد وإدخال/تحديث ${validTotal} سجل في قاعدة البيانات. هل تريد المتابعة؟`;

    if (!window.confirm(confirmText)) return;

    setErrorMsg(null);
    setSuccessMsg(null);
    setCommitting(true);
    try {
      const updated = await commitImportJob(activeJob.id);
      setActiveJob(updated);
      setSuccessMsg(
        `تم اعتماد عملية الاستيراد (#${updated.id}) بنجاح وحفظ السجلات الصالحة في قاعدة البيانات.`
      );
      await loadJobs();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setCommitting(false);
    }
  };

  const handleDownloadErrors = async (jobId: number) => {
    setErrorMsg(null);
    setDownloadingErrors(true);
    try {
      await downloadImportErrorsXlsx(jobId);
    } catch (err) {
      setErrorMsg(await extractBlobError(err));
    } finally {
      setDownloadingErrors(false);
    }
  };

  const canCommitActive =
    activeJob !== null &&
    activeJob.committed_at === null &&
    activeJob.status !== 'COMMITTED' &&
    activeJob.status !== 'FAILED' &&
    activeJob.valid_new_rows + activeJob.valid_update_rows > 0;

  return (
    <div className="space-y-6">
      {/* تنزيل القوالب الرسمية */}
      <div className="p-4 rounded-2xl bg-[#FAF7F0] border border-[#BBA168]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0B2E25] text-[#CEB682] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#0B2E25]">
              القالب الرسمي لاستيراد الموظفين
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              نزّل القالب المعتمد لتعبئة بيانات العاملين بالأعمدة المطابقة تماماً لنظام الوزارة.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloadingTpl}
            onClick={() => handleDownloadTemplate('xlsx')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>قالب Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            disabled={downloadingTpl}
            onClick={() => handleDownloadTemplate('csv')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/60 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>قالب CSV</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* نموذج رفع ومعاينة الملف */}
      <form
        onSubmit={handleUploadPreview}
        className="p-5 rounded-2xl bg-white border border-[#BBA168]/40 space-y-4 shadow-xs"
      >
        <h3 className="text-xs font-extrabold text-[#9E824C] border-b border-[#BBA168]/30 pb-1.5">
          الخطوة 1: رفع ملف البيانات للمعاينة والفحص (بدون تعديل قاعدة البيانات بعد)
        </h3>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-xs font-bold text-[#0B2E25] mb-1">
              ملف الموظفين (.xlsx أو .csv) *
            </label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-[#FAF7F0]/50 text-xs font-semibold file:ml-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-[#0B2E25] file:text-[#CEB682] file:text-xs file:font-bold cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2E25] mb-1">
              اسم الورقة Sheet (اختياري)
            </label>
            <input
              type="text"
              placeholder="الورقة الأولى افتراضياً"
              value={sheetName}
              onChange={(e) => setSheetName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2E25] mb-1">
              رقم صف العناوين (1 - 50)
            </label>
            <input
              type="number"
              min={1}
              max={50}
              dir="ltr"
              value={headerRow}
              onChange={(e) => setHeaderRow(toAsciiDigits(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-bold text-center"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? 'جاري تحليل الملف وفحص الأخطاء...' : 'رفع ومعاينة الملف'}</span>
          </button>
        </div>
      </form>

      {/* لوحة المعاينة والاعتماد للعملية المحددة */}
      {activeJob && (
        <div className="p-5 rounded-2xl bg-white border-2 border-[#BBA168] space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-extrabold text-[#0B2E25]">
                  نتيجة الفحص #{activeJob.id}: {activeJob.original_file_name}
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusBadgeClass(
                    activeJob.status
                  )}`}
                >
                  {activeJob.status_label_ar || activeJob.status}
                </span>
              </div>
              {activeJob.sheet_name && (
                <p className="text-[11px] text-slate-500 mt-0.5">
                  الورقة: {activeJob.sheet_name}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeJob.error_rows > 0 && (
                <button
                  type="button"
                  disabled={downloadingErrors}
                  onClick={() => handleDownloadErrors(activeJob.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 text-xs font-bold cursor-pointer"
                >
                  <FileWarning className="w-4 h-4" />
                  <span>
                    {downloadingErrors ? 'جاري التجهيز...' : 'تنزيل ملف الأخطاء (.xlsx)'}
                  </span>
                </button>
              )}

              {canCommitActive && (
                <button
                  type="button"
                  disabled={committing}
                  onClick={handleCommit}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>
                    {committing ? 'جاري اعتماد البيانات...' : 'الخطوة 2: اعتماد الاستيراد (Commit)'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* بطاقات إحصائيات الصفوف */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-bold text-slate-500">إجمالي الصفوف</p>
              <p className="text-xl font-extrabold text-[#0B2E25] mt-1">
                {activeJob.total_rows}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <p className="text-[11px] font-bold text-emerald-700">موظف جديد صالح</p>
              <p className="text-xl font-extrabold text-emerald-800 mt-1">
                {activeJob.valid_new_rows}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
              <p className="text-[11px] font-bold text-blue-700">تحديث سجل قائم</p>
              <p className="text-xl font-extrabold text-blue-800 mt-1">
                {activeJob.valid_update_rows}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
              <p className="text-[11px] font-bold text-amber-800">صفوف مكررة</p>
              <p className="text-xl font-extrabold text-amber-900 mt-1">
                {activeJob.duplicate_rows}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-red-50 border border-red-200">
              <p className="text-[11px] font-bold text-red-700">صفوف بها أخطاء</p>
              <p className="text-xl font-extrabold text-red-800 mt-1">
                {activeJob.error_rows}
              </p>
            </div>
          </div>

          {/* جدول الأخطاء التفصيلي */}
          {loadingErrors ? (
            <p className="text-xs text-slate-500 font-semibold text-center py-4">
              جاري جلب تفاصيل الأخطاء...
            </p>
          ) : jobErrors.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-extrabold text-red-800 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                <span>عينة الأخطاء المكتشفة ({jobErrors.length} من أصل {activeJob.error_rows}):</span>
              </p>
              <div className="overflow-x-auto rounded-xl border border-red-200 max-h-72">
                <table className="w-full text-xs text-right">
                  <thead className="bg-red-900 text-white sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-bold">الصف</th>
                      <th className="px-3 py-2 font-bold">العمود</th>
                      <th className="px-3 py-2 font-bold">القيمة المدخلة</th>
                      <th className="px-3 py-2 font-bold">نوع الخطأ</th>
                      <th className="px-3 py-2 font-bold">التفصيل بالعربية</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-100 bg-white">
                    {jobErrors.map((err, idx) => (
                      <tr key={idx} className="hover:bg-red-50/40">
                        <td className="px-3 py-2 font-mono font-bold text-red-900">
                          {err.row_number}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          {err.column_name || '—'}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 max-w-[160px] truncate">
                          {err.raw_value || 'فارغ'}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-red-50 text-red-800 font-bold text-[10px] border border-red-200">
                            {err.error_type_label_ar || err.error_type}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-red-800 font-semibold">
                          {err.error_message_ar}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>الملف سليم تماماً ولا يحتوي على أي أخطاء في التحقق.</span>
            </div>
          )}
        </div>
      )}

      {/* سجل عمليات الاستيراد السابقة */}
      <div className="bg-white rounded-2xl border border-[#BBA168]/40 overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-[#FAF7F0] border-b border-[#BBA168]/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#9E824C]" />
            <h3 className="text-xs font-extrabold text-[#0B2E25]">
              سجل عمليات الاستيراد السابقة (آخر 50 عملية)
            </h3>
          </div>
          <button
            type="button"
            onClick={loadJobs}
            disabled={loadingJobs}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0B2E25] hover:text-[#9E824C] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingJobs ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>

        {loadingJobs ? (
          <div className="p-8 text-center text-xs font-bold text-slate-500">
            جاري تحميل السجل...
          </div>
        ) : jobs.length === 0 ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">
            لم يتم تنفيذ أي عملية استيراد بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-[#0B2E25] text-[#CEB682]">
                <tr>
                  <th className="px-4 py-2.5 font-bold">#</th>
                  <th className="px-4 py-2.5 font-bold">اسم الملف</th>
                  <th className="px-4 py-2.5 font-bold">الصفوف (جديد/تحديث/أخطاء)</th>
                  <th className="px-4 py-2.5 font-bold">الحالة</th>
                  <th className="px-4 py-2.5 font-bold">تاريخ الرفع</th>
                  <th className="px-4 py-2.5 font-bold text-center">معاينة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.map((job) => (
                  <tr
                    key={job.id}
                    className={`hover:bg-[#FAF7F0]/70 ${
                      activeJob?.id === job.id ? 'bg-[#FAF7F0]' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-500">
                      #{job.id}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-[#0B2E25]">
                      {job.original_file_name}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      <span className="text-slate-700 font-bold">{job.total_rows}</span>{' '}
                      (<span className="text-emerald-700">+{job.valid_new_rows}</span> /{' '}
                      <span className="text-blue-700">~{job.valid_update_rows}</span> /{' '}
                      <span className="text-red-700">!{job.error_rows}</span>)
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                          job.status
                        )}`}
                      >
                        {job.status_label_ar || job.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600" dir="ltr">
                      {new Date(job.created_at).toLocaleString('ar-SY', {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleInspectJob(job)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF7F0] hover:bg-[#0B2E25] text-[#0B2E25] hover:text-[#CEB682] border border-[#BBA168]/60 font-bold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>تفاصيل</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}