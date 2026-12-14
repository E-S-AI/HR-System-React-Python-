import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, PartyPopper, Plus, Trash2, X } from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import {
  createHolidays,
  deleteHoliday,
  fetchHolidays,
} from '../../services/schedules';
import type { HolidayCreateResult, HolidayRead } from '../../types/schedules';
import { useAuth } from '../../context/AuthContext';

export function PublicHolidaysTab() {
  const { hasRole } = useAuth();
  const canManage = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR');
  const currentYear = new Date().getFullYear();

  const [year, setYear] = useState(currentYear);
  const [holidays, setHolidays] = useState<HolidayRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [nameAr, setNameAr] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [creating, setCreating] = useState(false);
  const [lastResult, setLastResult] = useState<HolidayCreateResult | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchHolidays(year);
      setHolidays(data);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => { load(); }, [load]);

  const openForm = () => {
    setShowForm(true);
    setNameAr('');
    setDateFrom('');
    setDateTo('');
    setLastResult(null);
    setErrorMsg(null);
  };

  const handleCreate = async () => {
    if (!nameAr.trim() || !dateFrom) {
      setErrorMsg('اسم العطلة وتاريخ البداية مطلوبان.');
      return;
    }
    setCreating(true);
    setErrorMsg(null);
    try {
      const result = await createHolidays({
        name_ar: nameAr.trim(),
        date_from: dateFrom,
        date_to: dateTo || null,
      });
      setLastResult(result);
      setSuccessMsg(
        `تم إنشاء ${result.created.length} يوم عطلة` +
          (result.skipped_existing.length ? ` (تخطي ${result.skipped_existing.length} موجودة)` : '') +
          '.'
      );
      await load();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('هل أنت متأكد من حذف هذه العطلة؟')) return;
    setDeletingId(id);
    setErrorMsg(null);
    try {
      await deleteHoliday(id);
      setSuccessMsg('تم حذف العطلة بنجاح.');
      await load();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setDeletingId(null);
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
          <PartyPopper className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            العطل الرسمية ({holidays.length})
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-bold text-[#0B2E25]">السنة</label>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
          >
            {Array.from({ length: 6 }, (_, i) => currentYear - 2 + i).map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          {canManage && (
            <button
              type="button"
              onClick={openForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة عطلة</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
        </div>
      ) : holidays.length === 0 ? (
        <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-8 text-center text-xs text-slate-500 shadow-sm">
          لا توجد عطل رسمية مسجلة لسنة {year}.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border-2 border-[#BBA168]/40 shadow-sm">
          <table className="w-full text-xs text-right bg-white">
            <thead className="bg-[#0B2E25] text-[#CEB682]">
              <tr>
                <th className="px-3 py-3 font-bold">#</th>
                <th className="px-3 py-3 font-bold">اسم العطلة</th>
                <th className="px-3 py-3 font-bold">التاريخ</th>
                {canManage && <th className="px-3 py-3 font-bold">إجراء</th>}
              </tr>
            </thead>
            <tbody>
              {holidays.map((h, idx) => (
                <tr key={h.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF7F0]'}>
                  <td className="px-3 py-2.5 font-mono">{h.id}</td>
                  <td className="px-3 py-2.5 font-bold text-[#0B2E25]">{h.name_ar}</td>
                  <td className="px-3 py-2.5 font-mono">{h.holiday_date}</td>
                  {canManage && (
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        disabled={deletingId === h.id}
                        onClick={() => handleDelete(h.id)}
                        className="px-2 py-1 rounded-lg border border-red-500 text-red-700 hover:bg-red-50 text-[10px] font-bold disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3 inline" /> حذف
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-[#0B2E25]">إضافة عطلة رسمية</h3>
              <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-[#0B2E25]">
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">اسم العطلة *</label>
              <input
                type="text"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                maxLength={200}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">من تاريخ *</label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">إلى تاريخ (اختياري)</label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
            </div>
            <p className="text-[10px] text-slate-500">
              الحد الأقصى لمدى الإدخال الواحد 31 يوماً. الأيام الموجودة مسبقاً يتم تخطيها تلقائياً.
            </p>
            {lastResult && lastResult.affected_requests.length > 0 && (
              <p className="text-[10px] text-indigo-700 font-bold">
                طلبات إجازة متأثرة: {lastResult.affected_requests.length}
              </p>
            )}
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold"
              >
                إغلاق
              </button>
              <button
                type="button"
                onClick={handleCreate}
                disabled={creating}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50"
              >
                {creating ? 'جاري الإنشاء...' : 'إضافة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
