import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, Upload } from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import {
  fetchDevices,
  importAttendanceFile,
  reEvaluateRange,
} from '../../services/attendance';
import type {
  AttendanceImportResult,
  AttendanceReEvaluateResult,
  BiometricDeviceRead,
} from '../../types/attendance';
import { useAuth } from '../../context/AuthContext';

export function AttendanceImportTab() {
  const { hasRole } = useAuth();
  const canReEvaluate = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR');

  // Import state
  const [devices, setDevices] = useState<BiometricDeviceRead[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [headerRow, setHeaderRow] = useState('1');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<AttendanceImportResult | null>(null);

  // Re-evaluate state
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [empId, setEmpId] = useState('');
  const [reEvaluating, setReEvaluating] = useState(false);
  const [reEvalResult, setReEvalResult] = useState<AttendanceReEvaluateResult | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchDevices().then(setDevices).catch(() => {});
  }, []);

  const handleImport = async () => {
    if (!file) return;
    setImporting(true);
    setErrorMsg(null);
    setImportResult(null);
    try {
      const result = await importAttendanceFile(
        file,
        deviceId ? Number(deviceId) : undefined,
        sheetName || undefined,
        headerRow ? Number(headerRow) : undefined
      );
      setImportResult(result);
      setSuccessMsg('تم استيراد ملف البصمة بنجاح.');
      setFile(null);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setImporting(false);
    }
  };

  const handleReEvaluate = async () => {
    if (!dateFrom || !dateTo) {
      setErrorMsg('يجب تحديد تاريخ البداية والنهاية.');
      return;
    }
    setReEvaluating(true);
    setErrorMsg(null);
    setReEvalResult(null);
    try {
      const res = await reEvaluateRange(dateFrom, dateTo, empId ? Number(empId) : undefined);
      setReEvalResult(res);
      setSuccessMsg('تمت إعادة التقييم بنجاح.');
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setReEvaluating(false);
    }
  };

  return (
    <div className="space-y-6">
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

      {/* ===== Import Section ===== */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Upload className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">استيراد ملف البصمة (Excel / CSV)</h3>
        </div>
        <p className="text-[11px] text-slate-500">
          الملف يجب أن يحتوي على 7 أعمدة: معرف البصمة، اسم الموظف، التاريخ، أول دخول، آخر خروج، الحالة، المديرية.
        </p>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-bold mb-1 text-[#0B2E25]">الملف *</label>
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1 text-[#0B2E25]">الجهاز المرتبط</label>
            <select
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
            >
              <option value="">بدون جهاز</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>{d.device_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1 text-[#0B2E25]">اسم الورقة (Excel)</label>
            <input
              type="text"
              value={sheetName}
              onChange={(e) => setSheetName(e.target.value)}
              placeholder="اختياري"
              className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1 text-[#0B2E25]">صف العنوان</label>
            <input
              type="number"
              min={1}
              value={headerRow}
              onChange={(e) => setHeaderRow(e.target.value)}
              className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              dir="ltr"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleImport}
          disabled={!file || importing}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50"
        >
          <Upload className="w-4 h-4" />
          {importing ? 'جاري الاستيراد...' : 'رفع واستيراد'}
        </button>

        {/* Result summary */}
        {importResult && (
          <div className="bg-[#FAF7F0] border-2 border-[#BBA168]/40 rounded-xl p-4 space-y-2 text-xs">
            <h4 className="font-bold text-[#0B2E25]">ملخص الاستيراد (رقم المهمة: {importResult.import_job_id})</h4>
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-white rounded-lg p-2 text-center border border-[#BBA168]/30">
                <div className="text-lg font-extrabold text-[#0B2E25]">{importResult.records_fetched}</div>
                <div className="text-[10px] text-slate-500">مستلم</div>
              </div>
              <div className="bg-white rounded-lg p-2 text-center border border-[#BBA168]/30">
                <div className="text-lg font-extrabold text-green-700">{importResult.records_inserted}</div>
                <div className="text-[10px] text-slate-500">مُدرج</div>
              </div>
              <div className="bg-white rounded-lg p-2 text-center border border-[#BBA168]/30">
                <div className="text-lg font-extrabold text-amber-700">{importResult.records_duplicated}</div>
                <div className="text-[10px] text-slate-500">مكرر</div>
              </div>
            </div>
            {importResult.unmapped_users.length > 0 && (
              <div className="mt-2">
                <p className="font-bold text-amber-700 mb-1">مستخدمون غير مرتبطين ({importResult.unmapped_users.length}):</p>
                <ul className="list-disc pr-5 space-y-0.5 text-slate-600">
                  {importResult.unmapped_users.slice(0, 10).map((u, i) => (
                    <li key={i}>{u.biometric_employee_name || u.biometric_user_id} — {u.biometric_user_id}</li>
                  ))}
                </ul>
              </div>
            )}
            {importResult.errors.length > 0 && (
              <div className="mt-2">
                <p className="font-bold text-red-700 mb-1">أخطاء ({importResult.errors.length}):</p>
                <ul className="list-disc pr-5 space-y-0.5 text-red-600">
                  {importResult.errors.slice(0, 10).map((e, i) => (
                    <li key={i}>{e.row ? `صف ${e.row}: ` : ''}{e.message}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===== Re-evaluate Section ===== */}
      {canReEvaluate && (
        <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-[#9E824C]" />
            <h3 className="text-sm font-extrabold text-[#0B2E25]">إعادة تقييم جماعية للحضور</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-bold mb-1 text-[#0B2E25]">من تاريخ *</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1 text-[#0B2E25]">إلى تاريخ *</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1 text-[#0B2E25]">رقم الموظف</label>
              <input
                type="number"
                placeholder="كل الموظفين"
                value={empId}
                onChange={(e) => setEmpId(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                dir="ltr"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={handleReEvaluate}
                disabled={reEvaluating}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold disabled:opacity-50 w-full justify-center"
              >
                <RefreshCw className="w-4 h-4" />
                {reEvaluating ? 'جاري التقييم...' : 'إعادة تقييم'}
              </button>
            </div>
          </div>
          {reEvalResult && (
            <div className="bg-[#FAF7F0] border-2 border-[#BBA168]/40 rounded-xl p-4 text-xs grid grid-cols-3 gap-2">
              <div className="bg-white rounded-lg p-2 text-center border border-[#BBA168]/30">
                <div className="text-lg font-extrabold text-[#0B2E25]">{reEvalResult.evaluated}</div>
                <div className="text-[10px] text-slate-500">تم تقييمها</div>
              </div>
              <div className="bg-white rounded-lg p-2 text-center border border-[#BBA168]/30">
                <div className="text-lg font-extrabold text-green-700">{reEvalResult.deductions_created}</div>
                <div className="text-[10px] text-slate-500">خصومات أُنشئت</div>
              </div>
              <div className="bg-white rounded-lg p-2 text-center border border-[#BBA168]/30">
                <div className="text-lg font-extrabold text-amber-700">{reEvalResult.deductions_removed}</div>
                <div className="text-[10px] text-slate-500">خصومات أُزيلت</div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
