import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import { fetchNoPunch72hAlerts } from '../../services/attendance';
import { fetchGovernorates, fetchOrgUnits } from '../../services/lookups';
import type { NoPunch72hAlertItem } from '../../types/attendance';
import type { Governorate, OrgUnit } from '../../types/org';

interface NoPunch72hTabProps {
  onCountChange?: (count: number) => void;
}

export function NoPunch72hTab({ onCountChange }: NoPunch72hTabProps) {
  const [items, setItems] = useState<NoPunch72hAlertItem[]>([]);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [govCode, setGovCode] = useState('');
  const [orgUnitId, setOrgUnitId] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetchGovernorates().catch(() => []),
      fetchOrgUnits().catch(() => []),
    ]).then(([govs, units]) => {
      setGovernorates(govs);
      setOrgUnits(units);
    });
  }, []);

  const govMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of governorates) m.set(g.code, g.name_ar);
    return m;
  }, [governorates]);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchNoPunch72hAlerts({
        governorate_code: govCode || undefined,
        org_unit_id: orgUnitId ? Number(orgUnitId) : undefined,
      });
      setItems(data);
      if (!govCode && !orgUnitId) {
        onCountChange?.(data.length);
      }
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, [govCode, orgUnitId, onCountChange]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  return (
    <div className="space-y-4">
      {/* شرح القاعدة */}
      <div className="p-4 rounded-2xl bg-red-50 border-2 border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div className="text-xs text-red-950 space-y-0.5">
            <p className="font-extrabold">
              تتبع الموظفين بدون بصمة خلال آخر 72 ساعة (دون تبرير)
            </p>
            <p className="text-red-800">
              يعرض العاملين الفعّالين الذين لم تُسجّل لهم أي بصمة خلال 72 ساعة (باستثناء العطل الأسبوعية والرسمية) ولا توجد لهم إجازة أو مهمة رسمية تغطي هذه الفترة.
            </p>
          </div>
        </div>
        <span className="self-start sm:self-center px-3 py-1 rounded-full bg-red-700 text-white text-xs font-extrabold whitespace-nowrap">
          {items.length} حالة تحتاج متابعة
        </span>
      </div>

      {/* فلاتر النطاق */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-4 flex flex-wrap gap-3 items-end shadow-xs">
        <div>
          <label className="block text-xs font-bold mb-1 text-[#0B2E25]">المحافظة</label>
          <select
            value={govCode}
            onChange={(e) => setGovCode(e.target.value)}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
          >
            <option value="">كل المحافظات</option>
            {governorates.map((g) => (
              <option key={g.code} value={g.code}>
                {g.name_ar} ({g.code})
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[220px] flex-1">
          <label className="block text-xs font-bold mb-1 text-[#0B2E25]">
            الوحدة التنظيمية
          </label>
          <select
            value={orgUnitId}
            onChange={(e) => setOrgUnitId(e.target.value)}
            className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
          >
            <option value="">كل الوحدات</option>
            {orgUnits.map((u) => (
              <option key={u.id} value={u.id}>
                {'— '.repeat(u.level_number - 1)}[{u.code}] {u.name_ar}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={loadAlerts}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث التنبيهات</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border-2 border-red-300 text-red-900 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* الجدول */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-8 text-center text-xs text-emerald-900 font-bold flex flex-col items-center gap-2">
          <CheckCircle2 className="w-7 h-7 text-emerald-600" />
          <span>لا يوجد أي موظف منقطع عن البصمة دون تبرير خلال آخر 72 ساعة.</span>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border-2 border-red-200 shadow-xs">
          <table className="w-full text-xs text-right bg-white">
            <thead className="bg-[#0B2E25] text-[#CEB682]">
              <tr>
                <th className="px-4 py-3 font-bold">اسم الموظف</th>
                <th className="px-4 py-3 font-bold">الكود الوظيفي</th>
                <th className="px-4 py-3 font-bold">المحافظة</th>
                <th className="px-4 py-3 font-bold">رمز البصمة</th>
                <th className="px-4 py-3 font-bold">آخر بصمة مسجلة</th>
                <th className="px-4 py-3 font-bold">المدة المنقضية</th>
                <th className="px-4 py-3 font-bold text-center">البطاقة الذاتية</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.employee_id} className="hover:bg-red-50/40">
                  <td className="px-4 py-3 font-bold text-[#0B2E25]">
                    {item.full_name_spaced}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700" dir="ltr">
                    {item.employee_code || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {govMap.get(item.governorate_code) || item.governorate_code}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600" dir="ltr">
                    {item.biometric_code || 'غير مربوط'}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600" dir="ltr">
                    {item.last_punch_at
                      ? new Date(item.last_punch_at).toLocaleString('ar-SY', {
                          year: 'numeric',
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'لا توجد بصمات سابقة'}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 font-bold text-[11px]">
                      <Clock className="w-3 h-3" />
                      {item.hours_since_last_punch !== null
                        ? `${Math.round(item.hours_since_last_punch)} ساعة`
                        : 'لم يبصم أبداً'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Link
                      to={`/employees/${item.employee_id}`}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#FAF7F0] hover:bg-[#0B2E25] text-[#0B2E25] hover:text-[#CEB682] border border-[#BBA168]/60 font-bold transition-colors"
                    >
                      <span>عرض البطاقة</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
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