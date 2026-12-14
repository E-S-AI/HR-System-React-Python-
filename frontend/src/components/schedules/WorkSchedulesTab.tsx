import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Plus, X } from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import { createWorkSchedule, fetchWorkSchedules } from '../../services/schedules';
import type { WorkScheduleRead } from '../../types/schedules';
import { useAuth } from '../../context/AuthContext';

export function WorkSchedulesTab() {
  const { hasRole } = useAuth();
  const canCreate = hasRole('CENTRAL_ADMIN');

  const [schedules, setSchedules] = useState<WorkScheduleRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [scheduleName, setScheduleName] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('15:00');
  const [lateGrace, setLateGrace] = useState('20');
  const [earlyGrace, setEarlyGrace] = useState('20');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [effectiveTo, setEffectiveTo] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchWorkSchedules();
      setSchedules(data);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openForm = () => {
    setShowForm(true);
    setScheduleName('');
    setStartTime('08:00');
    setEndTime('15:00');
    setLateGrace('20');
    setEarlyGrace('20');
    setEffectiveFrom('');
    setEffectiveTo('');
    setErrorMsg(null);
  };

  const handleCreate = async () => {
    if (!scheduleName.trim() || !effectiveFrom) {
      setErrorMsg('اسم الجدول وتاريخ البداية مطلوبان.');
      return;
    }
    setCreating(true);
    setErrorMsg(null);
    try {
      await createWorkSchedule({
        schedule_name_ar: scheduleName.trim(),
        official_start_time: startTime + ':00',
        official_end_time: endTime + ':00',
        late_grace_minutes: lateGrace ? Number(lateGrace) : 20,
        early_leave_grace_minutes: earlyGrace ? Number(earlyGrace) : 20,
        effective_from_date: effectiveFrom,
        effective_to_date: effectiveTo || null,
      });
      setSuccessMsg('تم إنشاء جدول الدوام بنجاح.');
      setShowForm(false);
      await load();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setCreating(false);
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
          <Clock className="w-5 h-5 text-[#9E824C]" />
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            جداول الدوام الرسمية ({schedules.length})
          </h3>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openForm}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة جدول دوام</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
        </div>
      ) : schedules.length === 0 ? (
        <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-8 text-center text-xs text-slate-500 shadow-sm">
          لا توجد جداول دوام بعد.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {schedules.map((s) => (
            <div
              key={s.id}
              className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-4 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-sm font-extrabold text-[#0B2E25]">{s.schedule_name_ar}</h4>
                <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full font-bold bg-[#BBA168] text-[#061F18]">
                  #{s.id}
                </span>
              </div>
              <div className="text-xs space-y-1 text-slate-600">
                <p><span className="font-bold">وقت البداية:</span> {s.official_start_time.slice(0, 5)}</p>
                <p><span className="font-bold">وقت الانتهاء:</span> {s.official_end_time.slice(0, 5)}</p>
                <p><span className="font-bold">مهلة التأخير:</span> {s.late_grace_minutes} دقيقة (قبل {s.late_cutoff_time.slice(0, 5)})</p>
                <p><span className="font-bold">مهلة الانصراف المبكر:</span> {s.early_leave_grace_minutes} دقيقة (بعد {s.early_leave_cutoff_time.slice(0, 5)})</p>
                <p><span className="font-bold">مجموع الدقائق:</span> {s.workday_minutes} دقيقة</p>
                <p><span className="font-bold">ساري من:</span> {s.effective_from_date}</p>
                {s.effective_to_date && (
                  <p><span className="font-bold">إلى:</span> {s.effective_to_date}</p>
                )}
                {s.updated_at && (
                  <p className="text-[10px] text-slate-400">آخر تحديث: {new Date(s.updated_at).toLocaleString('ar')}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-[#0B2E25]">إنشاء جدول دوام جديد</h3>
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
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">اسم الجدول *</label>
              <input
                type="text"
                value={scheduleName}
                onChange={(e) => setScheduleName(e.target.value)}
                maxLength={150}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">وقت البداية *</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">وقت الانتهاء *</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                  dir="ltr"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">مهلة التأخير (دقائق)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={lateGrace}
                  onChange={(e) => setLateGrace(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">مهلة الانصراف المبكر (دقائق)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={earlyGrace}
                  onChange={(e) => setEarlyGrace(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                  dir="ltr"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">ساري من *</label>
                <input
                  type="date"
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">ساري إلى (اختياري)</label>
                <input
                  type="date"
                  value={effectiveTo}
                  onChange={(e) => setEffectiveTo(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleCreate}
                disabled={creating}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50"
              >
                {creating ? 'جاري الإنشاء...' : 'إنشاء'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
