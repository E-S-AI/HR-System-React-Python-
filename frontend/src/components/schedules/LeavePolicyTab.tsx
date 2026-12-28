import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
} from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import {
  fetchLeavePolicy,
  syncYearBalances,
  updateLeavePolicy,
  type LeavePolicyRead,
  type LeaveTierItem,
} from '../../services/leavePolicy';

export function LeavePolicyTab() {
  const [policy, setPolicy] = useState<LeavePolicyRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncYear, setSyncYear] = useState(new Date().getFullYear());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLeavePolicy();
      setPolicy(data);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleTierChange = (
    idx: number,
    field: keyof LeaveTierItem,
    raw: string
  ) => {
    if (!policy) return;
    const next = [...policy.tiers];
    if (field === 'max_service_years') {
      next[idx] = { ...next[idx], max_service_years: raw === '' ? null : Number(raw) };
    } else {
      next[idx] = { ...next[idx], [field]: Number(raw) };
    }
    setPolicy({ ...policy, tiers: next });
  };

  const addTier = () => {
    if (!policy) return;
    const last = policy.tiers[policy.tiers.length - 1];
    const start = last ? (last.max_service_years ?? last.min_service_years + 5) : 0;
    const updated = policy.tiers.map((t, i) =>
      i === policy.tiers.length - 1 && t.max_service_years === null
        ? { ...t, max_service_years: start }
        : t
    );
    updated.push({ min_service_years: start, max_service_years: null, entitled_days: 30 });
    setPolicy({ ...policy, tiers: updated });
  };

  const removeTier = (idx: number) => {
    if (!policy || policy.tiers.length <= 1) return;
    const next = policy.tiers.filter((_, i) => i !== idx);
    next[next.length - 1] = { ...next[next.length - 1], max_service_years: null };
    setPolicy({ ...policy, tiers: next });
  };

  const handleSave = async () => {
    if (!policy) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const saved = await updateLeavePolicy({
        accrual_mode: policy.accrual_mode,
        accrual_unlock_months: policy.accrual_unlock_months,
        contract_wait_months: policy.contract_wait_months,
        max_consecutive_admin_days: policy.max_consecutive_admin_days,
        allow_advance_borrowing: policy.allow_advance_borrowing,
        hourly_min_minutes: policy.hourly_min_minutes,
        hourly_max_minutes: policy.hourly_max_minutes,
        tiers: policy.tiers,
      });
      setPolicy(saved);
      setSuccessMsg('تم حفظ سياسة الإجازات والشرائح بنجاح وتطبيقها فوراً.');
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncYear = async () => {
    if (
      !confirm(
        `سيتم تحديث دقائق اليوم والشرائح لجميع أرصدة سنة ${syncYear} وفق جدول الدوام الساري والشرائح المعتمدة. هل تريد المتابعة؟`
      )
    ) {
      return;
    }
    setSyncing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await syncYearBalances(syncYear);
      setSuccessMsg(
        `تم تحديث ${res.updated_balances} رصيد موظف لسنة ${res.year} بنجاح.`
      );
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSyncing(false);
    }
  };

  if (loading || !policy) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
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

      {/* الإعدادات العامة */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/40 p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-[#9E824C]" />
            <h3 className="text-sm font-extrabold text-[#0B2E25]">
              قواعد احتساب واستحقاق الإجازات (مرن حسب القرارات)
            </h3>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#FAF7F0] border border-[#BBA168] text-[#0B2E25]">
            الدوام الساري اليوم: {policy.current_workday_minutes} دقيقة (
            {(policy.current_workday_minutes / 60).toFixed(1)} ساعة)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-[#0B2E25] mb-1">
              آلية استحقاق الرصيد
            </label>
            <select
              value={policy.accrual_mode}
              onChange={(e) =>
                setPolicy({
                  ...policy,
                  accrual_mode: e.target.value as 'MONTHLY_CUMULATIVE' | 'ANNUAL_UPFRONT',
                })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
            >
              <option value="MONTHLY_CUMULATIVE">تراكمي شهري (لا سحب من المستقبل)</option>
              <option value="ANNUAL_UPFRONT">سنوي كامل بداية السنة</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2E25] mb-1">
              فترة فتح الإجازات بعد المباشرة (أشهر)
            </label>
            <input
              type="number"
              min={0}
              max={24}
              value={policy.accrual_unlock_months}
              onChange={(e) =>
                setPolicy({ ...policy, accrual_unlock_months: Number(e.target.value) })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2E25] mb-1">
              فترة انتظار المتعاقد (أشهر)
            </label>
            <input
              type="number"
              min={0}
              max={24}
              value={policy.contract_wait_months}
              onChange={(e) =>
                setPolicy({ ...policy, contract_wait_months: Number(e.target.value) })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2E25] mb-1">
              الحد الأقصى للإجازة الإدارية المتتالية (أيام عمل)
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={policy.max_consecutive_admin_days}
              onChange={(e) =>
                setPolicy({
                  ...policy,
                  max_consecutive_admin_days: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2E25] mb-1">
              الحد الأدنى للإجازة الساعية (دقيقة)
            </label>
            <input
              type="number"
              min={15}
              max={240}
              value={policy.hourly_min_minutes}
              onChange={(e) =>
                setPolicy({ ...policy, hourly_min_minutes: Number(e.target.value) })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B2E25] mb-1">
              الحد الأقصى للإجازة الساعية (دقيقة)
            </label>
            <input
              type="number"
              min={30}
              max={480}
              value={policy.hourly_max_minutes}
              onChange={(e) =>
                setPolicy({ ...policy, hourly_max_minutes: Number(e.target.value) })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-bold text-[#0B2E25] cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={policy.allow_advance_borrowing}
            onChange={(e) =>
              setPolicy({ ...policy, allow_advance_borrowing: e.target.checked })
            }
            className="accent-[#0B2E25]"
          />
          <span>السماح بالسحب المسبق من رصيد الأشهر القادمة (غير موصى به افتراضياً)</span>
        </label>
      </div>

      {/* شرائح الخدمة */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/40 p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-extrabold text-[#0B2E25]">
            شرائح الاستحقاق السنوي حسب سنوات الخدمة
          </h3>
          <button
            type="button"
            onClick={addTier}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168] text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة شريحة</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#0B2E25] text-[#CEB682]">
              <tr>
                <th className="px-3 py-2 font-bold">من (سنة خدمة)</th>
                <th className="px-3 py-2 font-bold">إلى (أقل من — فارغ للمفتوحة)</th>
                <th className="px-3 py-2 font-bold">الأيام السنوية</th>
                <th className="px-3 py-2 font-bold">التراكم الشهري (بالساعات)</th>
                <th className="px-3 py-2 font-bold text-center">حذف</th>
              </tr>
            </thead>
            <tbody>
              {policy.tiers.map((t, idx) => {
                const monthlyHours = (
                  (t.entitled_days / 12) *
                  (policy.current_workday_minutes / 60)
                ).toFixed(2);
                return (
                  <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF7F0]'}>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={0}
                        value={t.min_service_years}
                        onChange={(e) =>
                          handleTierChange(idx, 'min_service_years', e.target.value)
                        }
                        className="w-24 px-2 py-1 rounded-lg border border-slate-300 font-bold"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={1}
                        placeholder="مفتوحة"
                        value={t.max_service_years ?? ''}
                        onChange={(e) =>
                          handleTierChange(idx, 'max_service_years', e.target.value)
                        }
                        className="w-24 px-2 py-1 rounded-lg border border-slate-300 font-bold"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={t.entitled_days}
                        onChange={(e) =>
                          handleTierChange(idx, 'entitled_days', e.target.value)
                        }
                        className="w-24 px-2 py-1 rounded-lg border border-slate-300 font-bold"
                      />
                    </td>
                    <td className="px-3 py-2 text-slate-600 font-semibold">
                      {(t.entitled_days / 12).toFixed(2)} يوم ({monthlyHours} ساعة/شهر)
                    </td>
                    <td className="px-3 py-2 text-center">
                      {policy.tiers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeTier(idx)}
                          className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ السياسة والشرائح'}</span>
          </button>
        </div>
      </div>

      {/* مزامنة الأرصدة الحالية عند صدور قرار تعديل الدوام (مثلاً 8 ساعات) */}
      <div className="bg-[#FAF7F0] rounded-2xl border-2 border-[#BBA168]/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h4 className="text-sm font-extrabold text-[#0B2E25]">
            تطبيق قرار ساعات الدوام / الشرائح على أرصدة الموظفين الحالية
          </h4>
          <p className="text-xs text-slate-600">
            بعد إضافة جدول دوام جديد (مثلاً 08:00 – 16:00 = 480 دقيقة) أو تعديل الشرائح، اضغط هنا لتحديث دقائق اليوم والسقف السنوي لجميع الموظفين في السنة المحددة.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            type="number"
            min={2020}
            max={2100}
            value={syncYear}
            onChange={(e) => setSyncYear(Number(e.target.value))}
            className="w-24 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
          />
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncYear}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#9E824C] hover:bg-[#BBA168] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'جاري التحديث...' : 'مزامنة أرصدة السنة'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}