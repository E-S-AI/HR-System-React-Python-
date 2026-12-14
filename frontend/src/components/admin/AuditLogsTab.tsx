import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronLeft, ChevronRight, ScrollText, Search } from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import { fetchAuditLogs } from '../../services/admin';
import type { AuditLogParams, AuditLogRead } from '../../types/admin';
import { useLabels } from '../../context/LabelsContext';

const PAGE_SIZE = 50;

export function AuditLogsTab() {
  const { getLabel } = useLabels();

  const [filters, setFilters] = useState<AuditLogParams>({
    user_id: undefined,
    action_type: '',
    target_table: '',
    date_from: '',
    date_to: '',
  });
  const [logs, setLogs] = useState<AuditLogRead[]>([]);
  const [skip, setSkip] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const load = useCallback(async (currentSkip: number) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: AuditLogParams = {
        ...filters,
        skip: currentSkip,
        limit: PAGE_SIZE,
      };
      if (!params.action_type) delete params.action_type;
      if (!params.target_table) delete params.target_table;
      if (!params.date_from) delete params.date_from;
      if (!params.date_to) delete params.date_to;
      if (!params.user_id) delete params.user_id;

      const data = await fetchAuditLogs(params);
      setLogs(data);
      setHasMore(data.length === PAGE_SIZE);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(0); }, []);

  const handleSearch = () => {
    setSkip(0);
    load(0);
  };

  const nextPage = () => {
    const next = skip + PAGE_SIZE;
    setSkip(next);
    load(next);
  };

  const prevPage = () => {
    const prev = Math.max(0, skip - PAGE_SIZE);
    setSkip(prev);
    load(prev);
  };

  const toggleExpand = (id: number) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const renderJson = (label: string, data: Record<string, unknown> | null) => {
    if (!data) return null;
    return (
      <div className="mb-2">
        <p className="font-bold text-[#0B2E25] text-[11px] mb-1">{label}:</p>
        <pre
          className="bg-[#061F18] text-[#CEB682] rounded-lg p-2.5 text-[10px] overflow-x-auto max-h-48 overflow-y-auto"
          dir="ltr"
        >
          {JSON.stringify(data, null, 2)}
        </pre>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border-2 border-red-300 text-red-900 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-4 flex flex-wrap gap-3 items-end shadow-sm">
        <div>
          <label className="block text-xs font-bold mb-1 text-[#0B2E25]">رقم المستخدم</label>
          <input
            type="number"
            value={filters.user_id || ''}
            onChange={(e) => setFilters((f) => ({ ...f, user_id: e.target.value ? Number(e.target.value) : undefined }))}
            placeholder="اختياري"
            className="w-24 px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
            dir="ltr"
          />
        </div>
        <div>
          <label className="block text-xs font-bold mb-1 text-[#0B2E25]">نوع الحركة</label>
          <select
            value={filters.action_type || ''}
            onChange={(e) => setFilters((f) => ({ ...f, action_type: e.target.value }))}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
          >
            <option value="">كل الأنواع</option>
            {[
              'LOGIN_SUCCESS', 'LOGIN_FAILED', 'USER_CREATE', 'PASSWORD_RESET',
              'PIN_RESET', 'USER_UNLOCK', 'TWOFA_RESET', 'SCOPE_CHANGE',
              'SCHEDULE_CHANGE', 'HOLIDAY_CHANGE', 'ANNUAL_GRANT_RUN', 'AUTO_REJECT_72H_RUN',
            ].map((c) => (
              <option key={c} value={c}>{getLabel('audit_action', c)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold mb-1 text-[#0B2E25]">الجدول المستهدف</label>
          <input
            type="text"
            value={filters.target_table || ''}
            onChange={(e) => setFilters((f) => ({ ...f, target_table: e.target.value }))}
            placeholder="مثال: users"
            className="w-32 px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
            dir="ltr"
          />
        </div>
        <div>
          <label className="block text-xs font-bold mb-1 text-[#0B2E25]">من تاريخ</label>
          <input
            type="date"
            value={filters.date_from || ''}
            onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold mb-1 text-[#0B2E25]">إلى تاريخ</label>
          <input
            type="date"
            value={filters.date_to || ''}
            onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={handleSearch}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold"
        >
          <Search className="w-4 h-4" />
          <span>بحث</span>
        </button>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
        </div>
      ) : logs.length === 0 ? (
        <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-8 text-center text-xs text-slate-500 shadow-sm">
          <ScrollText className="w-6 h-6 mx-auto mb-2 text-slate-400" />
          لا توجد سجلات تدقيق بالمعايير المحددة.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-2xl border-2 border-[#BBA168]/40 shadow-sm">
            <table className="w-full text-xs text-right bg-white">
              <thead className="bg-[#0B2E25] text-[#CEB682]">
                <tr>
                  <th className="px-3 py-3 font-bold"></th>
                  <th className="px-3 py-3 font-bold">#</th>
                  <th className="px-3 py-3 font-bold">التاريخ والوقت</th>
                  <th className="px-3 py-3 font-bold">المستخدم</th>
                  <th className="px-3 py-3 font-bold">نوع الحركة</th>
                  <th className="px-3 py-3 font-bold">الجدول المستهدف</th>
                  <th className="px-3 py-3 font-bold">معرف السجل</th>
                  <th className="px-3 py-3 font-bold">عنوان IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log, idx) => (
                  <>
                    <tr
                      key={log.id}
                      className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF7F0]'}
                      onClick={() => toggleExpand(log.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-[#9E824C] transition-transform ${
                            expandedId === log.id ? 'rotate-180' : ''
                          }`}
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono">{log.id}</td>
                      <td className="px-3 py-2.5">{new Date(log.created_at).toLocaleString('ar')}</td>
                      <td className="px-3 py-2.5 font-mono">{log.user_id || 'نظام'}</td>
                      <td className="px-3 py-2.5 font-bold text-[#0B2E25]">
                        {log.action_type_label_ar || getLabel('audit_action', log.action_type)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600" dir="ltr">{log.target_table}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-500" dir="ltr">{log.target_record_id || '—'}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-500" dir="ltr">{log.ip_address || '—'}</td>
                    </tr>
                    {expandedId === log.id && (
                      <tr key={`${log.id}-expanded`} className="bg-[#FAF7F0]">
                        <td colSpan={8} className="px-4 py-3">
                          <div className="bg-white border border-[#BBA168]/40 rounded-xl p-3">
                            {renderJson('البيانات السابقة (قبل)', log.old_data)}
                            {renderJson('البيانات الجديدة (بعد)', log.new_data)}
                            {!log.old_data && !log.new_data && (
                              <p className="text-[11px] text-slate-500">لا توجد تفاصيل JSON لهذه الحركة.</p>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={prevPage}
              disabled={skip === 0}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border-2 border-[#BBA168]/40 text-[#0B2E25] text-xs font-bold disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              السابق
            </button>
            <span className="text-xs text-slate-500 font-bold">من {skip + 1} إلى {skip + logs.length}</span>
            <button
              type="button"
              onClick={nextPage}
              disabled={!hasMore}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border-2 border-[#BBA168]/40 text-[#0B2E25] text-xs font-bold disabled:opacity-40 hover:bg-slate-50"
            >
              التالي
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
