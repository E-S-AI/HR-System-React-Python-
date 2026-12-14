import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDownUp,
  CheckCircle2,
  Clock,
  Gift,
  Plus,
  RefreshCcw,
  Search,
  X,
} from 'lucide-react';
import { extractErrorMessage, toAsciiDigits } from '../../lib/api';
import { fetchEmployees } from '../../services/employees';
import {
  adjustBalance,
  fetchBalanceTransactions,
  fetchEmployeeBalances,
  grantLeaveBalances,
  recalculateBalance,
} from '../../services/leaves';
import type {
  AdjustRequest,
  BalanceRead,
  GrantRequest,
  TransactionRead,
} from '../../types/leaves';
import type { EmployeeRead } from '../../types/employee';
import { useAuth } from '../../context/AuthContext';

export function BalancesTab() {
  const { user } = useAuth();

  const [employees, setEmployees] = useState<EmployeeRead[]>([]);
  const [empSearch, setEmpSearch] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeRead | null>(null);

  const [balances, setBalances] = useState<BalanceRead[]>([]);
  const [transactions, setTransactions] = useState<TransactionRead[]>([]);
  const [selectedBalanceId, setSelectedBalanceId] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Manual Adjust modal
  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustYear, setAdjustYear] = useState(new Date().getFullYear());
  const [adjustDeltaMinutes, setAdjustDeltaMinutes] = useState('');
  const [adjustNotes, setAdjustNotes] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // Annual Grant modal
  const [showGrant, setShowGrant] = useState(false);
  const [grantYear, setGrantYear] = useState(new Date().getFullYear());
  const [grantAllEmployees, setGrantAllEmployees] = useState(true);
  const [granting, setGranting] = useState(false);

  // Recalculate modal
  const [showRecalc, setShowRecalc] = useState(false);
  const [recalcYear, setRecalcYear] = useState(new Date().getFullYear());
  const [recalcing, setRecalcing] = useState(false);

  const searchEmployees = useCallback(async (search: string) => {
    try {
      const data = await fetchEmployees({ search: search || undefined, limit: 30 });
      setEmployees(data);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    searchEmployees('');
  }, [searchEmployees]);

  const loadBalances = async (empId: number, year?: number) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchEmployeeBalances(empId, year);
      setBalances(data);
      setTransactions([]);
      setSelectedBalanceId(null);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  };

  const loadTransactions = async (balanceId: number) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchBalanceTransactions(balanceId);
      setTransactions(data);
      setSelectedBalanceId(balanceId);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  };

  const handleAdjust = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee) return;
    setAdjusting(true);
    setErrorMsg(null);
    try {
      const payload: AdjustRequest = {
        employee_id: selectedEmployee.id,
        year: adjustYear,
        delta_minutes: parseInt(toAsciiDigits(adjustDeltaMinutes.trim()), 10),
        notes: adjustNotes.trim(),
      };
      await adjustBalance(payload);
      setShowAdjust(false);
      setSuccessMsg('تم تعديل الرصيد بنجاح.');
      await loadBalances(selectedEmployee.id, adjustYear);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setAdjusting(false);
    }
  };

  const handleGrant = async (e: FormEvent) => {
    e.preventDefault();
    setGranting(true);
    setErrorMsg(null);
    try {
      const payload: GrantRequest = {
        year: grantYear,
        employee_id: grantAllEmployees ? undefined : selectedEmployee?.id,
      };
      const result = await grantLeaveBalances(payload);
      setShowGrant(false);
      setSuccessMsg(
        `تم منح رصيد سنوي ${grantYear} لـ ${result.created} موظف. (${result.minutes_per_day} دقيقة/يوم)`
      );
      if (selectedEmployee) await loadBalances(selectedEmployee.id, grantYear);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setGranting(false);
    }
  };

  const handleRecalc = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee) return;
    setRecalcing(true);
    setErrorMsg(null);
    try {
      await recalculateBalance({
        employee_id: selectedEmployee.id,
        year: recalcYear,
      });
      setShowRecalc(false);
      setSuccessMsg('تم إعادة حساب الرصيد بنجاح.');
      await loadBalances(selectedEmployee.id, recalcYear);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setRecalcing(false);
    }
  };

  const isCentralAdminOrHR = user?.roles.includes('CENTRAL_ADMIN') || user?.roles.includes('CENTRAL_HR');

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

      {/* Top Actions (Grant + Recalc + Adjust) */}
      <div className="flex flex-wrap gap-2 justify-end">
        {isCentralAdminOrHR && (
          <button
            type="button"
            onClick={() => {
              setShowGrant(true);
              setGrantYear(new Date().getFullYear());
              setGrantAllEmployees(true);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold"
          >
            <Gift className="w-4 h-4" />
            <span>منح رصيد سنوي</span>
          </button>
        )}
        {selectedEmployee && (
          <>
            <button
              type="button"
              onClick={() => {
                setShowRecalc(true);
                setRecalcYear(new Date().getFullYear());
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#114235] hover:bg-[#0B2E25] text-[#CEB682] border border-[#BBA168] text-xs font-bold"
            >
              <RefreshCcw className="w-4 h-4" />
              <span>إعادة حساب</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAdjust(true);
                setAdjustYear(new Date().getFullYear());
                setAdjustDeltaMinutes('');
                setAdjustNotes('');
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#9E824C] hover:bg-[#BBA168] text-white border border-[#BBA168] text-xs font-bold"
            >
              <ArrowDownUp className="w-4 h-4" />
              <span>تعديل يدوي</span>
            </button>
          </>
        )}
      </div>

      {/* Employee Search */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 shadow-sm">
        <label className="block text-xs font-bold mb-2 text-[#0B2E25]">
          اختر موظفاً لعرض أرصدته
        </label>
        <div className="relative">
          <Search className="absolute top-2.5 right-3 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={empSearch}
            onChange={(e) => {
              setEmpSearch(e.target.value);
              searchEmployees(e.target.value.trim());
            }}
            placeholder="ابحث بالاسم أو الرقم أو الرقم الوطني..."
            className="w-full pr-9 pl-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
          />
        </div>
        {selectedEmployee ? (
          <div className="mt-3 p-3 bg-[#FAF7F0] border border-[#BBA168]/40 rounded-xl text-xs flex justify-between items-center">
            <div>
              <div className="font-bold text-[#0B2E25]">
                {selectedEmployee.full_name_spaced}
              </div>
              {selectedEmployee.employee_code && (
                <div className="text-slate-500 font-mono">
                  {selectedEmployee.employee_code}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedEmployee(null);
                setBalances([]);
                setTransactions([]);
                setSelectedBalanceId(null);
              }}
              className="text-red-600 hover:text-red-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <div className="mt-2 max-h-48 overflow-auto border border-[#BBA168]/30 rounded-xl divide-y divide-[#BBA168]/20">
            {employees.slice(0, 20).map((emp) => (
              <button
                key={emp.id}
                type="button"
                onClick={() => {
                  setSelectedEmployee(emp);
                  setEmpSearch(emp.full_name_spaced);
                  loadBalances(emp.id);
                }}
                className="w-full text-right px-3 py-2 text-xs hover:bg-[#FAF7F0] flex justify-between items-center"
              >
                <span className="font-bold text-[#0B2E25]">
                  {emp.full_name_spaced}
                </span>
                {emp.employee_code && (
                  <span className="text-slate-500 font-mono">
                    {emp.employee_code}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Balances Section */}
      {selectedEmployee && (
        <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Clock className="w-5 h-5 text-[#9E824C]" />
            <h3 className="text-sm font-extrabold text-[#0B2E25]">
              أرصدة الإجازات ({balances.length})
            </h3>
          </div>

          {loading && balances.length === 0 ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
            </div>
          ) : balances.length === 0 ? (
            <p className="text-xs text-slate-500">
              لا توجد أرصدة لهذا الموظف بعد. استخدم زر "منح رصيد سنوي" أعلاه.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {balances.map((bal) => {
                const days = Math.floor(bal.remaining_minutes / bal.minutes_per_day);
                const remainMin = bal.remaining_minutes % bal.minutes_per_day;
                const hours = Math.floor(remainMin / 60);
                const mins = remainMin % 60;

                return (
                  <div
                    key={bal.id}
                    className="p-4 border border-[#BBA168]/30 rounded-xl bg-[#FAF7F0] space-y-2"
                  >
                    <div className="flex justify-between items-start">
                      <div className="text-sm font-bold text-[#0B2E25]">
                        {bal.leave_type_name_ar}
                      </div>
                      <span className="text-xs bg-[#0B2E25] text-[#CEB682] px-2 py-0.5 rounded-full font-bold">
                        {bal.year}
                      </span>
                    </div>
                    <div className="text-lg font-extrabold text-[#9E824C]">
                      {days} يوم {hours > 0 && `· ${hours} ساعة`}{' '}
                      {mins > 0 && `· ${mins} دقيقة`}
                    </div>
                    <div className="text-xs text-slate-600 space-y-0.5">
                      <div>• المستحق: {bal.entitled_minutes} دقيقة</div>
                      <div>• المستخدم: {bal.used_minutes} دقيقة</div>
                      <div>• المحجوز: {bal.reserved_minutes} دقيقة</div>
                      <div>• الباقي: {bal.remaining_minutes} دقيقة</div>
                      <div>
                        • سنوات الخدمة: {bal.service_years_snapshot.toFixed(2)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadTransactions(bal.id)}
                      className="w-full mt-2 px-3 py-1.5 rounded-lg border border-[#BBA168] text-[#0B2E25] hover:bg-[#F4EFE2] text-xs font-bold"
                    >
                      عرض سجل الحركات
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Transactions Ledger */}
      {selectedBalanceId && (
        <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Plus className="w-5 h-5 text-[#9E824C]" />
            <h3 className="text-sm font-extrabold text-[#0B2E25]">
              سجل الحركات (Ledger) — رصيد #{selectedBalanceId} ({transactions.length})
            </h3>
          </div>

          {loading && transactions.length === 0 ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
            </div>
          ) : transactions.length === 0 ? (
            <p className="text-xs text-slate-500">لا توجد حركات لهذا الرصيد بعد.</p>
          ) : (
            <div className="overflow-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F4EFE2] text-[#0B2E25] font-bold border-b-2 border-[#BBA168]">
                  <tr>
                    <th className="p-2.5 text-right">#</th>
                    <th className="p-2.5 text-right">نوع الحركة</th>
                    <th className="p-2.5 text-right">الدقائق (+/-)</th>
                    <th className="p-2.5 text-right">الملاحظات</th>
                    <th className="p-2.5 text-right">المستخدم</th>
                    <th className="p-2.5 text-right">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#BBA168]/20">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#FAF7F0]">
                      <td className="p-2.5 font-medium">{tx.id}</td>
                      <td className="p-2.5">
                        {tx.transaction_type_label_ar || tx.transaction_type}
                      </td>
                      <td
                        className={`p-2.5 font-bold font-mono ${
                          tx.delta_minutes > 0
                            ? 'text-green-700'
                            : tx.delta_minutes < 0
                              ? 'text-red-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {tx.delta_minutes > 0 && '+'}
                        {tx.delta_minutes}
                      </td>
                      <td className="p-2.5">{tx.notes || '—'}</td>
                      <td className="p-2.5">{tx.created_by_user_id || '—'}</td>
                      <td className="p-2.5 font-mono">
                        {new Date(tx.created_at).toLocaleString('ar')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===== Manual Adjust Modal ===== */}
      {showAdjust && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleAdjust}
            className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#0B2E25]">
                تعديل الرصيد يدوياً
              </h3>
              <button
                type="button"
                onClick={() => setShowAdjust(false)}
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
                الموظف
              </label>
              <div className="p-2.5 bg-[#FAF7F0] border border-[#BBA168]/40 rounded-xl text-xs font-bold text-[#0B2E25]">
                {selectedEmployee?.full_name_spaced}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                السنة *
              </label>
              <input
                type="number"
                value={adjustYear}
                onChange={(e) => setAdjustYear(parseInt(e.target.value, 10))}
                min={2000}
                max={2100}
                required
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                الدقائق (+/-) * (-200000..200000)
              </label>
              <input
                type="text"
                value={adjustDeltaMinutes}
                onChange={(e) => setAdjustDeltaMinutes(e.target.value)}
                placeholder="مثال: +480 (8 ساعات) أو -60 (ساعة)"
                required
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                أدخل رقماً موجباً (زيادة) أو سالباً (خصم).
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                الملاحظات * (5–255 حرف)
              </label>
              <textarea
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                rows={2}
                minLength={5}
                maxLength={255}
                required
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                placeholder="وصف سبب التعديل (إلزامي)"
              />
            </div>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowAdjust(false)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={adjusting}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50"
              >
                {adjusting ? 'جاري التعديل...' : 'تعديل'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===== Annual Grant Modal ===== */}
      {showGrant && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleGrant}
            className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#0B2E25]">
                منح رصيد سنوي
              </h3>
              <button
                type="button"
                onClick={() => setShowGrant(false)}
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
                السنة *
              </label>
              <input
                type="number"
                value={grantYear}
                onChange={(e) => setGrantYear(parseInt(e.target.value, 10))}
                min={2000}
                max={2100}
                required
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={grantAllEmployees}
                  onChange={() => setGrantAllEmployees(true)}
                  className="w-4 h-4"
                />
                <span className="text-xs font-bold text-[#0B2E25]">
                  منح جميع الموظفين المؤهلين
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={!grantAllEmployees}
                  onChange={() => setGrantAllEmployees(false)}
                  className="w-4 h-4"
                />
                <span className="text-xs font-bold text-[#0B2E25]">
                  منح الموظف المحدد فقط
                </span>
              </label>
            </div>

            {!grantAllEmployees && selectedEmployee && (
              <div className="p-2.5 bg-[#FAF7F0] border border-[#BBA168]/40 rounded-xl text-xs font-bold text-[#0B2E25]">
                {selectedEmployee.full_name_spaced}
              </div>
            )}

            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-300 rounded-lg p-2.5">
              ⚠ هذا الإجراء يُنشئ أرصدة جديدة للموظفين الذين لم يحصلوا على رصيد هذه السنة بعد.
            </p>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowGrant(false)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={granting}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50"
              >
                {granting ? 'جاري المنح...' : 'منح'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===== Recalculate Modal ===== */}
      {showRecalc && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleRecalc}
            className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-extrabold text-[#0B2E25]">
                إعادة حساب الرصيد
              </h3>
              <button
                type="button"
                onClick={() => setShowRecalc(false)}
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
                الموظف
              </label>
              <div className="p-2.5 bg-[#FAF7F0] border border-[#BBA168]/40 rounded-xl text-xs font-bold text-[#0B2E25]">
                {selectedEmployee?.full_name_spaced}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                السنة *
              </label>
              <input
                type="number"
                value={recalcYear}
                onChange={(e) => setRecalcYear(parseInt(e.target.value, 10))}
                min={2000}
                max={2100}
                required
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>

            <p className="text-xs text-slate-600 bg-[#FAF7F0] border border-[#BBA168]/30 rounded-lg p-2.5">
              تُعيد حساب المستحق بناءً على سنوات الخدمة ونوع الإجازة.
            </p>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowRecalc(false)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={recalcing}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50"
              >
                {recalcing ? 'جاري الحساب...' : 'إعادة حساب'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
