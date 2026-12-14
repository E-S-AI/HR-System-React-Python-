import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Download, FileSpreadsheet, Fingerprint, X } from 'lucide-react';
import { AttendanceRecordsTab } from '../components/attendance/AttendanceRecordsTab';
import { AttendanceImportTab } from '../components/attendance/AttendanceImportTab';
import { DevicesSyncLogsTab } from '../components/attendance/DevicesSyncLogsTab';
import { NoPunch72hTab } from '../components/attendance/NoPunch72hTab';
import { fetchNoPunch72hAlerts } from '../services/attendance';
import { fetchGovernorates } from '../services/lookups';
import { api, extractErrorMessage } from '../lib/api';
import type { Governorate } from '../types/org';

type TabKey = 'records' | 'alerts' | 'import' | 'devices';

function defaultDateRange(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return { from: `${y}-${m}-01`, to: `${y}-${m}-${d}` };
}

export function AttendancePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as TabKey) || 'records';
  const [activeTab, setActiveTab] = useState<TabKey>(
    ['records', 'alerts', 'import', 'devices'].includes(initialTab)
      ? initialTab
      : 'records'
  );
  const [noPunchCount, setNoPunchCount] = useState<number | null>(null);

  // نافذة تصدير ملف المخالفات (غياب غير مبرر / تأخير / انصراف مبكر)
  const [exportOpen, setExportOpen] = useState(false);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [dateFrom, setDateFrom] = useState(() => defaultDateRange().from);
  const [dateTo, setDateTo] = useState(() => defaultDateRange().to);
  const [govCode, setGovCode] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    fetchNoPunch72hAlerts()
      .then((list) => setNoPunchCount(list.length))
      .catch(() => {});
    fetchGovernorates()
      .then(setGovernorates)
      .catch(() => {});
  }, []);

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    if (key === 'records') {
      searchParams.delete('tab');
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ tab: key }, { replace: true });
    }
  };

  const handleExportViolations = async (e: FormEvent) => {
    e.preventDefault();
    setExportError(null);
    if (!dateFrom || !dateTo) {
      setExportError('يرجى تحديد تاريخ البداية والنهاية.');
      return;
    }
    if (dateFrom > dateTo) {
      setExportError('تاريخ البداية يجب أن يسبق تاريخ النهاية.');
      return;
    }
    setExporting(true);
    try {
      const params: Record<string, string> = {
        date_from: dateFrom,
        date_to: dateTo,
      };
      if (govCode) params.governorate_code = govCode;

      const res = await api.get('/attendance/reports/violations.xlsx', {
        params,
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance_violations_${dateFrom}_${dateTo}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setExportOpen(false);
    } catch (err) {
      setExportError(extractErrorMessage(err).summary);
    } finally {
      setExporting(false);
    }
  };

  const tabs: Array<{ key: TabKey; label: string; isAlert?: boolean }> = [
    { key: 'records', label: 'سجلات الحضور والمراجعة' },
    { key: 'alerts', label: 'بدون بصمة خلال 72 ساعة', isAlert: true },
    { key: 'import', label: 'استيراد البصمة وإعادة التقييم' },
    { key: 'devices', label: 'الأجهزة وسجل المزامنة' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3 border-b-2 border-[#BBA168] pb-3">
        <div className="flex items-center gap-3">
          <Fingerprint className="w-7 h-7 text-[#9E824C]" />
          <h1 className="text-2xl font-extrabold text-[#0B2E25]">
            الحضور والبصمة الذكية
          </h1>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setExportError(null);
              setExportOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-extrabold shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>تصدير المخالفات (غياب / تأخير / انصراف مبكر)</span>
          </button>

          {noPunchCount !== null && noPunchCount > 0 && activeTab !== 'alerts' && (
            <button
              type="button"
              onClick={() => handleTabChange('alerts')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-800 border-2 border-red-300 text-xs font-extrabold cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <span>تنبيه: {noPunchCount} موظف بدون بصمة خلال 72 ساعة (دون تبرير)</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b-2 border-[#BBA168]/30 pb-2">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => handleTabChange(tab.key)}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-t-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === tab.key
                ? 'bg-[#0B2E25] text-[#CEB682] border-2 border-b-0 border-[#BBA168]'
                : 'bg-[#FAF7F0] text-[#0B2E25] hover:bg-[#F4EFE2] border-2 border-transparent'
            }`}
          >
            {tab.isAlert && (
              <AlertTriangle
                className={`w-3.5 h-3.5 ${
                  activeTab === tab.key ? 'text-amber-300' : 'text-red-600'
                }`}
              />
            )}
            <span>{tab.label}</span>
            {tab.isAlert && noPunchCount !== null && noPunchCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold">
                {noPunchCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="bg-[#F8F7F3] rounded-2xl p-5 min-h-[400px]">
        {activeTab === 'records' && <AttendanceRecordsTab />}
        {activeTab === 'alerts' && <NoPunch72hTab onCountChange={setNoPunchCount} />}
        {activeTab === 'import' && <AttendanceImportTab />}
        {activeTab === 'devices' && <DevicesSyncLogsTab />}
      </div>

      {/* نافذة تصدير ملف المخالفات */}
      {exportOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-md shadow-2xl overflow-hidden">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5" />
                <h3 className="font-bold text-sm">
                  تصدير تقرير المخالفات (Excel)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setExportOpen(false)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleExportViolations} className="p-5 space-y-4">
              <p className="text-[11px] text-slate-600 leading-relaxed bg-[#FAF7F0] p-3 rounded-xl border border-[#BBA168]/40">
                يصدر ملف Excel بـ 4 أوراق (ملخص، الغيابات غير المبررة، التأخير الصباحي،
                الانصراف المبكر) للموظفين <strong>على رأس عملهم</strong> فقط، مع استبعاد
                المعفين من البصمة والعطل الرسمية والإجازات المعتمدة.
              </p>

              {exportError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {exportError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    من تاريخ *
                  </label>
                  <input
                    type="date"
                    required
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    إلى تاريخ *
                  </label>
                  <input
                    type="date"
                    required
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  المحافظة (اختياري — اتركه فارغاً للكل)
                </label>
                <select
                  value={govCode}
                  onChange={(e) => setGovCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                >
                  <option value="">— جميع المحافظات —</option>
                  {governorates.map((g) => (
                    <option key={g.code} value={g.code}>
                      {g.name_ar} ({g.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setExportOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={exporting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{exporting ? 'جاري التصدير...' : 'تنزيل ملف Excel'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}