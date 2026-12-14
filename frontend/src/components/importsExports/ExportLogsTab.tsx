import { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw, AlertCircle } from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import { fetchExportLogs } from '../../services/importsExports';
import type { ExportLogRead } from '../../types/importsExports';

export function ExportLogsTab() {
  const [logs, setLogs] = useState<ExportLogRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchExportLogs(100);
      setLogs(data);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            سجل التدقيق لعمليات التصدير ({logs.length})
          </h3>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/50 text-xs font-bold text-[#0B2E25] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-xs font-bold text-slate-500">
          جاري تحميل سجل التصدير...
        </div>
      ) : logs.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-[#FAF7F0]/60 border border-[#BBA168]/40 text-xs text-slate-500 font-semibold">
          لا توجد عمليات تصدير مسجلة حتى الآن.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#BBA168]/40 bg-white">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#0B2E25] text-[#CEB682]">
              <tr>
                <th className="px-4 py-3 font-bold">#</th>
                <th className="px-4 py-3 font-bold">التاريخ والوقت</th>
                <th className="px-4 py-3 font-bold">المستخدم</th>
                <th className="px-4 py-3 font-bold">الوحدة</th>
                <th className="px-4 py-3 font-bold">عدد السجلات</th>
                <th className="px-4 py-3 font-bold">الأعمدة المختارة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-[#FAF7F0]/60">
                  <td className="px-4 py-3 font-mono font-bold text-slate-500">
                    #{log.id}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap" dir="ltr">
                    {new Date(log.exported_at).toLocaleString('ar-SY', {
                      year: 'numeric',
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-[#0B2E25]">
                    #{log.exported_by_user_id}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-700">
                    {log.module_name}
                  </td>
                  <td className="px-4 py-3 font-mono font-extrabold text-[#0B2E25]">
                    {log.exported_rows_count}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {log.selected_columns
                      ? `${log.selected_columns.length} عمود`
                      : 'الافتراضية'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}