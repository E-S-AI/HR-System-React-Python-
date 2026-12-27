import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  ScrollText,
  Trash2,
  X,
} from 'lucide-react';
import { extractErrorMessage } from '../../lib/api';
import {
  createDevice,
  deleteDevice,
  fetchDevices,
  fetchSyncLogs,
  syncPlatformAttendance,
  updateDevice,
} from '../../services/attendance';
import type {
  AttendanceSyncLogRead,
  BiometricDeviceRead,
  PlatformSyncResult,
} from '../../types/attendance';
import { useAuth } from '../../context/AuthContext';
import { useLabels } from '../../context/LabelsContext';

interface DeviceFormState {
  id: number | null; // null => create
  device_name: string;
  platform_url: string;
  is_active: boolean;
}

export function DevicesSyncLogsTab() {
  const { hasRole } = useAuth();
  const { getLabel } = useLabels();
  const canManage = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR');

  const [devices, setDevices] = useState<BiometricDeviceRead[]>([]);
  const [logs, setLogs] = useState<AttendanceSyncLogRead[]>([]);
  const [logDeviceFilter, setLogDeviceFilter] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [form, setForm] = useState<DeviceFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Platform API Sync state
  const [syncDateFrom, setSyncDateFrom] = useState('');
  const [syncDateTo, setSyncDateTo] = useState('');
  const [syncDeviceId, setSyncDeviceId] = useState('');
  const [syncDeptId, setSyncDeptId] = useState('');
  const [syncDirectOnly, setSyncDirectOnly] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<PlatformSyncResult | null>(null);

  const load = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [d, l] = await Promise.all([
        fetchDevices(),
        fetchSyncLogs(
          logDeviceFilter ? Number(logDeviceFilter) : undefined,
          50
        ),
      ]);
      setDevices(d);
      setLogs(l);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    }
  }, [logDeviceFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handlePlatformSync = async () => {
    if (syncDateFrom && syncDateTo && syncDateFrom > syncDateTo) {
      setErrorMsg('تاريخ البداية يجب أن يسبق أو يساوي تاريخ النهاية.');
      return;
    }
    setSyncing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setSyncResult(null);
    try {
      const deptNum = syncDeptId.trim() ? Number(syncDeptId.trim()) : undefined;
      const result = await syncPlatformAttendance({
        date_from: syncDateFrom || undefined,
        date_to: syncDateTo || undefined,
        device_id: syncDeviceId ? Number(syncDeviceId) : undefined,
        department_id: deptNum && !Number.isNaN(deptNum) ? deptNum : undefined,
        direct_only: deptNum ? syncDirectOnly : false,
      });
      setSyncResult(result);
      setSuccessMsg(
        `تمت المزامنة بنجاح للفترة (${result.date_from} إلى ${result.date_to}).`
      );
      await load();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSyncing(false);
    }
  };

  const openCreate = () => {
    setForm({ id: null, device_name: '', platform_url: '', is_active: true });
    setErrorMsg(null);
  };

  const openEdit = (d: BiometricDeviceRead) => {
    setForm({
      id: d.id,
      device_name: d.device_name,
      platform_url: d.platform_url || '',
      is_active: d.is_active,
    });
    setErrorMsg(null);
  };

  const handleSave = async () => {
    if (!form || !form.device_name.trim()) {
      setErrorMsg('اسم الجهاز مطلوب.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      if (form.id === null) {
        await createDevice({
          device_name: form.device_name.trim(),
          platform_url: form.platform_url || null,
          is_active: form.is_active,
        });
        setSuccessMsg('تم إنشاء الجهاز بنجاح.');
      } else {
        await updateDevice(form.id, {
          device_name: form.device_name.trim(),
          platform_url: form.platform_url || null,
          is_active: form.is_active,
        });
        setSuccessMsg('تم تحديث الجهاز بنجاح.');
      }
      setForm(null);
      await load();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('هل أنت متأكد من حذف هذا الجهاز؟')) return;
    setDeletingId(id);
    setErrorMsg(null);
    try {
      await deleteDevice(id);
      setSuccessMsg('تم حذف الجهاز بنجاح.');
      await load();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setDeletingId(null);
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

      {/* ===== Platform API Direct Sync ===== */}
      {canManage && (
        <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-[#9E824C]" />
              <div>
                <h3 className="text-sm font-extrabold text-[#0B2E25]">
                  مزامنة مباشرة من منصة البصامة (API)
                </h3>
                <p className="text-[11px] text-slate-500">
                  اترك التواريخ فارغة لسحب آخر يومين تلقائياً، أو حدد فترة ومعرف وحدة لفصل الإدارة المركزية/المديرية.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={syncing}
              onClick={handlePlatformSync}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'جاري المزامنة...' : 'مزامنة الآن'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1 text-[#0B2E25]">
                من تاريخ
              </label>
              <input
                type="date"
                value={syncDateFrom}
                onChange={(e) => setSyncDateFrom(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold mb-1 text-[#0B2E25]">
                إلى تاريخ
              </label>
              <input
                type="date"
                value={syncDateTo}
                onChange={(e) => setSyncDateTo(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold mb-1 text-[#0B2E25]">
                ربط بجهاز (اختياري)
              </label>
              <select
                value={syncDeviceId}
                onChange={(e) => setSyncDeviceId(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
              >
                <option value="">بدون تحديد جهاز</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.device_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold mb-1 text-[#0B2E25]">
                معرف الوحدة بالبصامة (اختياري)
              </label>
              <input
                type="number"
                min={1}
                placeholder="department_id"
                value={syncDeptId}
                onChange={(e) => {
                  setSyncDeptId(e.target.value);
                  if (!e.target.value.trim()) setSyncDirectOnly(false);
                }}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
              />
            </div>

            <div className="flex items-end pb-2">
              <label
                className={`flex items-center gap-2 text-xs font-bold ${
                  syncDeptId.trim() ? 'text-[#0B2E25]' : 'text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!syncDeptId.trim()}
                  checked={syncDirectOnly}
                  onChange={(e) => setSyncDirectOnly(e.target.checked)}
                  className="w-4 h-4 accent-[#0B2E25]"
                />
                <span>موظفو الوحدة فقط (direct_only)</span>
              </label>
            </div>
          </div>

          {syncResult && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-[#BBA168]/30 text-center text-xs">
              <div className="bg-[#FAF7F0] rounded-xl p-2.5 border border-[#BBA168]/30">
                <div className="text-[10px] text-slate-500">المستلم</div>
                <div className="font-extrabold text-[#0B2E25] text-sm">
                  {syncResult.records_fetched}
                </div>
              </div>
              <div className="bg-green-50 rounded-xl p-2.5 border border-green-200">
                <div className="text-[10px] text-green-700">مُدرج جديد</div>
                <div className="font-extrabold text-green-800 text-sm">
                  {syncResult.records_inserted}
                </div>
              </div>
              <div className="bg-amber-50 rounded-xl p-2.5 border border-amber-200">
                <div className="text-[10px] text-amber-700">محدّث / مكرر</div>
                <div className="font-extrabold text-amber-800 text-sm">
                  {syncResult.records_updated}
                </div>
              </div>
              <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200">
                <div className="text-[10px] text-slate-600">مستبعد (غير نشط)</div>
                <div className="font-extrabold text-slate-800 text-sm">
                  {syncResult.records_skipped_inactive}
                </div>
              </div>
              <div className="bg-red-50 rounded-xl p-2.5 border border-red-200">
                <div className="text-[10px] text-red-700">غير مرتبط</div>
                <div className="font-extrabold text-red-800 text-sm">
                  {syncResult.unmapped_users_count}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== Devices ===== */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <Monitor className="w-5 h-5 text-[#9E824C]" />
            <h3 className="text-sm font-extrabold text-[#0B2E25]">
              أجهزة البصمة ({devices.length})
            </h3>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة جهاز</span>
            </button>
          )}
        </div>

        {devices.length === 0 ? (
          <div className="bg-[#FAF7F0] border border-[#BBA168]/30 rounded-xl p-6 text-center text-xs text-slate-500">
            لا توجد أجهزة بصمة مسجلة بعد.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#BBA168]/30">
            <table className="w-full text-xs text-right bg-white">
              <thead className="bg-[#0B2E25] text-[#CEB682]">
                <tr>
                  <th className="px-3 py-2.5 font-bold">#</th>
                  <th className="px-3 py-2.5 font-bold">اسم الجهاز</th>
                  <th className="px-3 py-2.5 font-bold">عنوان المنصة</th>
                  <th className="px-3 py-2.5 font-bold">آخر مزامنة</th>
                  <th className="px-3 py-2.5 font-bold">نشط</th>
                  {canManage && <th className="px-3 py-2.5 font-bold">الإجراءات</th>}
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.id} className="border-t border-[#BBA168]/20">
                    <td className="px-3 py-2 font-mono">{d.id}</td>
                    <td className="px-3 py-2 font-bold text-[#0B2E25]">{d.device_name}</td>
                    <td className="px-3 py-2 font-mono text-slate-500" dir="ltr">
                      {d.platform_url || '—'}
                    </td>
                    <td className="px-3 py-2">
                      {d.last_sync_at ? new Date(d.last_sync_at).toLocaleString('ar') : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${d.is_active ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-600'}`}>
                        {d.is_active ? 'نشط' : 'معطل'}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-3 py-2">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(d)}
                            className="px-2 py-1 rounded-lg bg-[#0B2E25] text-[#CEB682] text-[10px] font-bold hover:bg-[#114235] border border-[#BBA168]"
                          >
                            <Pencil className="w-3 h-3 inline" /> تعديل
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === d.id}
                            onClick={() => handleDelete(d.id)}
                            className="px-2 py-1 rounded-lg border border-red-500 text-red-700 hover:bg-red-50 text-[10px] font-bold disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3 inline" /> حذف
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ===== Sync Logs ===== */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <ScrollText className="w-5 h-5 text-[#9E824C]" />
            <h3 className="text-sm font-extrabold text-[#0B2E25]">سجل عمليات المزامنة</h3>
          </div>
          <select
            value={logDeviceFilter}
            onChange={(e) => setLogDeviceFilter(e.target.value)}
            className="px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
          >
            <option value="">كل الأجهزة</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>{d.device_name}</option>
            ))}
          </select>
        </div>

        {logs.length === 0 ? (
          <div className="bg-[#FAF7F0] border border-[#BBA168]/30 rounded-xl p-6 text-center text-xs text-slate-500">
            لا توجد عمليات مزامنة مسجلة.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#BBA168]/30">
            <table className="w-full text-xs text-right bg-white">
              <thead className="bg-[#0B2E25] text-[#CEB682]">
                <tr>
                  <th className="px-3 py-2.5 font-bold">#</th>
                  <th className="px-3 py-2.5 font-bold">المصدر</th>
                  <th className="px-3 py-2.5 font-bold">بدأت</th>
                  <th className="px-3 py-2.5 font-bold">انتهت</th>
                  <th className="px-3 py-2.5 font-bold">مستلم</th>
                  <th className="px-3 py-2.5 font-bold">مُدرج</th>
                  <th className="px-3 py-2.5 font-bold">مكرر</th>
                  <th className="px-3 py-2.5 font-bold">غير مرتبط</th>
                  <th className="px-3 py-2.5 font-bold">خطأ</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-t border-[#BBA168]/20">
                    <td className="px-3 py-2 font-mono">{l.id}</td>
                    <td className="px-3 py-2">{l.sync_source_label_ar || getLabel('attendance_sync_source', l.sync_source)}</td>
                    <td className="px-3 py-2">{new Date(l.started_at).toLocaleString('ar')}</td>
                    <td className="px-3 py-2">{l.finished_at ? new Date(l.finished_at).toLocaleString('ar') : '—'}</td>
                    <td className="px-3 py-2 text-center">{l.records_fetched}</td>
                    <td className="px-3 py-2 text-center text-green-700 font-bold">{l.records_inserted}</td>
                    <td className="px-3 py-2 text-center text-amber-700">{l.records_duplicated}</td>
                    <td className="px-3 py-2 text-center text-red-700 font-bold">{l.unmapped_users_count}</td>
                    <td className="px-3 py-2 max-w-[200px] truncate text-slate-500" title={l.error_details || ''}>
                      {l.error_details || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ===== Device Form Modal ===== */}
      {form && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-[#0B2E25]">
                {form.id === null ? 'إضافة جهاز بصمة' : 'تعديل جهاز بصمة'}
              </h3>
              <button type="button" onClick={() => setForm(null)} className="text-slate-400 hover:text-[#0B2E25]">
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
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">اسم الجهاز *</label>
              <input
                type="text"
                value={form.device_name}
                onChange={(e) => setForm({ ...form, device_name: e.target.value })}
                maxLength={200}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">عنوان المنصة (URL)</label>
              <input
                type="url"
                value={form.platform_url}
                onChange={(e) => setForm({ ...form, platform_url: e.target.value })}
                maxLength={500}
                placeholder="اختياري"
                dir="ltr"
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-[#0B2E25]">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="w-4 h-4 accent-[#0B2E25]"
              />
              <span>الجهاز نشط</span>
            </label>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : 'حفظ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}