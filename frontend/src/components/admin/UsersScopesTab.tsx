import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Key,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { extractErrorMessage, toAsciiDigits } from '../../lib/api';
import {
  addUserScope,
  createEmployeeAccount,
  createStaffAccount,
  fetchUserScopes,
  fetchUsers,
  removeUserScope,
  reset2fa,
  resetPassword,
  resetPin,
  unlockUser,
  updateUserStatus,
} from '../../services/admin';
import { fetchEmployees } from '../../services/employees';
import { fetchOrgUnits, fetchGovernorates } from '../../services/lookups';
import type { UserRead } from '../../types/admin';
import type { EmployeeRead } from '../../types/employee';
import type { OrgUnit, Governorate } from '../../types/org';
import { useLabels } from '../../context/LabelsContext';
import { useAuth } from '../../context/AuthContext';

const ROLE_LABELS_AR: Record<string, string> = {
  CENTRAL_ADMIN: 'مسؤول النظام',
  CENTRAL_HR: 'موارد بشرية مركزية',
  DIRECTORATE_HR: 'موارد بشرية فرعية',
  MANAGER: 'مدير وحدة / موافق مباشر',
  EMPLOYEE: 'موظف',
};

type UserRow = UserRead & {
  employee_name?: string | null;
  employee_code?: string | null;
};

function normAr(val: string | null | undefined): string {
  if (!val) return '';
  return toAsciiDigits(val)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

export function UsersScopesTab() {
  const { getLabel } = useLabels();
  const { hasRole } = useAuth();
  const isAdmin = hasRole('CENTRAL_ADMIN');

  const [users, setUsers] = useState<UserRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeRead[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Search & filters for users table
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'locked'>('all');

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [createType, setCreateType] = useState<'employee' | 'staff'>('employee');
  const [empSearch, setEmpSearch] = useState('');
  const [empResults, setEmpResults] = useState<EmployeeRead[]>([]);
  const [empSearching, setEmpSearching] = useState(false);
  const [selectedEmp, setSelectedEmp] = useState<EmployeeRead | null>(null);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'CENTRAL_ADMIN' | 'CENTRAL_HR' | 'DIRECTORATE_HR'>('CENTRAL_HR');
  const [staffOrgUnit, setStaffOrgUnit] = useState('');
  const [staffGov, setStaffGov] = useState('');
  const [staffIncludeSub, setStaffIncludeSub] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createdPin, setCreatedPin] = useState<string | null>(null);

  // Scopes modal
  const [scopesUser, setScopesUser] = useState<UserRow | null>(null);
  const [userScopes, setUserScopes] = useState<any[]>([]);
  const [scopesLoading, setScopesLoading] = useState(false);
  const [scopeOrgUnit, setScopeOrgUnit] = useState('');
  const [scopeGov, setScopeGov] = useState('');
  const [scopeIncludeSub, setScopeIncludeSub] = useState(true);
  const [addingScopeTo, setAddingScopeTo] = useState<number | null>(null);
  const [deletingScopeId, setDeletingScopeId] = useState<number | null>(null);

  // Action states
  const [actionUser, setActionUser] = useState<number | null>(null);
  const [showPasswordReset, setShowPasswordReset] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [resettingPin, setResettingPin] = useState<number | null>(null);
  const [resetting2fa, setResetting2fa] = useState<number | null>(null);
  const [unlocking, setUnlocking] = useState<number | null>(null);
  const [toggling, setToggling] = useState<number | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const u = await fetchUsers(0, 200);
      setUsers(u);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  }, []);

  // الحمل الثانوي (قوائم الاختيار) مستقل عن جدول المستخدمين: فشل أي طلب لا يفرّغ الجدول
  const loadAuxData = useCallback(async () => {
    await Promise.all([
      fetchEmployees({ limit: 200 })
        .then(setEmployees)
        .catch(() => {}),
      ...(isAdmin
        ? [
            fetchOrgUnits()
              .then(setOrgUnits)
              .catch(() => {}),
            fetchGovernorates()
              .then(setGovernorates)
              .catch(() => {}),
          ]
        : []),
    ]);
  }, [isAdmin]);

  useEffect(() => {
    loadUsers();
    loadAuxData();
  }, [loadUsers, loadAuxData]);

  // بحث مباشر من السيرفر في كامل قاعدة الموظفين (المسموحين ضمن النطاق) عند إنشاء حساب موظف
  useEffect(() => {
    if (!showCreate || (isAdmin && createType !== 'employee')) return;
    const q = toAsciiDigits(empSearch).trim();
    if (!q) {
      setEmpResults([]);
      setEmpSearching(false);
      return;
    }

    let cancelled = false;
    setEmpSearching(true);
    const timer = setTimeout(async () => {
      try {
        const data = await fetchEmployees({ search: q, limit: 30 });
        if (!cancelled) setEmpResults(data);
      } catch {
        if (!cancelled) setEmpResults([]);
      } finally {
        if (!cancelled) setEmpSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [empSearch, showCreate, createType, isAdmin]);

  const employeeMap = useMemo(() => {
    const map = new Map<number, EmployeeRead>();
    for (const emp of employees) map.set(emp.id, emp);
    return map;
  }, [employees]);

  const filteredUsers = useMemo(() => {
    const rawQ = toAsciiDigits(userSearch).trim().toLowerCase();
    const normQ = normAr(userSearch);
    const words = normQ ? normQ.split(' ') : [];
    const compactQ = normQ.replace(/\s+/g, '');
    const digitsQ = rawQ.replace(/\D+/g, '');

    return users.filter((u) => {
      if (isAdmin && roleFilter && !u.roles.includes(roleFilter)) return false;
      if (statusFilter === 'active' && !u.is_active) return false;
      if (statusFilter === 'inactive' && u.is_active) return false;
      if (statusFilter === 'locked' && !u.locked_until) return false;

      if (rawQ) {
        const emp = u.employee_id ? employeeMap.get(u.employee_id) : undefined;
        const empName = u.employee_name || emp?.full_name_spaced || '';
        const empCode = u.employee_code || emp?.employee_code || '';
        const phoneStr = toAsciiDigits(u.phone_number || '').toLowerCase();
        const phoneDigits = phoneStr.replace(/\D+/g, '');

        const matchPhone =
          phoneStr.includes(rawQ) ||
          (digitsQ.length >= 3 && phoneDigits.includes(digitsQ));
        const matchId = String(u.id) === rawQ || String(u.employee_id || '') === rawQ;
        const matchEmpCode = empCode.toLowerCase().includes(rawQ);

        const normEmpName = normAr(empName);
        const matchEmpName =
          Boolean(normEmpName) &&
          ((words.length > 0 && words.every((w) => normEmpName.includes(w))) ||
            (compactQ.length >= 2 && normEmpName.replace(/\s+/g, '').includes(compactQ)));

        if (!matchPhone && !matchId && !matchEmpName && !matchEmpCode) return false;
      }
      return true;
    });
  }, [users, userSearch, roleFilter, statusFilter, employeeMap, isAdmin]);

  const hasActiveFilter = Boolean(
    userSearch.trim() || (isAdmin && roleFilter) || statusFilter !== 'all'
  );

  const roleLabel = (code: string) => ROLE_LABELS_AR[code] || getLabel('roles', code) || code;

  const openCreate = () => {
    setShowCreate(true);
    setCreateType('employee');
    setEmpSearch('');
    setEmpResults([]);
    setEmpSearching(false);
    setSelectedEmp(null);
    setPhone('');
    setPassword('');
    setStaffRole('CENTRAL_HR');
    setStaffOrgUnit('');
    setStaffGov('');
    setStaffIncludeSub(true);
    setCreatedPin(null);
    setErrorMsg(null);
  };

  const handleCreate = async () => {
    if (!isAdmin || createType === 'employee') {
      if (!selectedEmp || !password.trim()) {
        setErrorMsg('الموظف وكلمة السر مطلوبان.');
        return;
      }
      setCreating(true);
      setErrorMsg(null);
      try {
        const result = await createEmployeeAccount({
          employee_id: selectedEmp.id,
          password,
          phone_number: phone ? toAsciiDigits(phone).trim() : null,
        });
        setCreatedPin(result.static_pin);
        setSuccessMsg(`تم إنشاء حساب الموظف. الرمز السري (مرة واحدة): ${result.static_pin}`);
        await loadUsers();
      } catch (err) {
        setErrorMsg(extractErrorMessage(err).summary);
      } finally {
        setCreating(false);
      }
    } else {
      if (!phone.trim() || !password.trim()) {
        setErrorMsg('رقم الهاتف وكلمة السر مطلوبان.');
        return;
      }
      if (staffRole === 'DIRECTORATE_HR' && !staffOrgUnit && !staffGov) {
        setErrorMsg('يجب اختيار المديرية الفرعية (الوحدة التنظيمية) أو المحافظة.');
        return;
      }
      setCreating(true);
      setErrorMsg(null);
      try {
        const result = await createStaffAccount({
          phone_number: toAsciiDigits(phone).trim(),
          password,
          role_code: staffRole,
          employee_id: selectedEmp?.id || null,
          ...(staffRole === 'DIRECTORATE_HR'
            ? {
                org_unit_id: staffOrgUnit ? Number(staffOrgUnit) : null,
                governorate_code: staffGov || null,
                include_sub_units: staffIncludeSub,
              }
            : {}),
        });
        setCreatedPin(result.static_pin);
        setSuccessMsg(`تم إنشاء الحساب الإداري بنجاح. الرمز السري: ${result.static_pin}`);
        await loadUsers();
      } catch (err) {
        setErrorMsg(extractErrorMessage(err).summary);
      } finally {
        setCreating(false);
      }
    }
  };

  const openScopes = async (user: UserRow) => {
    if (!isAdmin) return;
    setScopesUser(user);
    setScopesLoading(true);
    setErrorMsg(null);
    try {
      const scopes = await fetchUserScopes(user.id);
      setUserScopes(scopes);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setScopesLoading(false);
    }
  };

  const handleAddScope = async () => {
    if (!isAdmin || !scopesUser || (!scopeOrgUnit && !scopeGov)) {
      setErrorMsg('حدد وحدة تنظيمية أو محافظة.');
      return;
    }
    setAddingScopeTo(scopesUser.id);
    setErrorMsg(null);
    try {
      const scope = await addUserScope(scopesUser.id, {
        org_unit_id: scopeOrgUnit ? Number(scopeOrgUnit) : null,
        governorate_code: scopeGov || null,
        include_sub_units: scopeIncludeSub,
      });
      setUserScopes([...userScopes, scope]);
      setScopeOrgUnit('');
      setScopeGov('');
      setScopeIncludeSub(true);
      setSuccessMsg('تم إضافة صلاحية جديدة.');
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setAddingScopeTo(null);
    }
  };

  const handleRemoveScope = async (scopeId: number) => {
    if (!isAdmin || !scopesUser) return;
    if (!confirm('هل أنت متأكد من إزالة هذه الصلاحية؟')) return;
    setDeletingScopeId(scopeId);
    setErrorMsg(null);
    try {
      await removeUserScope(scopesUser.id, scopeId);
      setUserScopes(userScopes.filter((s) => s.id !== scopeId));
      setSuccessMsg('تم إزالة الصلاحية.');
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setDeletingScopeId(null);
    }
  };

  const handleResetPin = async (userId: number) => {
    setResettingPin(userId);
    setErrorMsg(null);
    try {
      const result = await resetPin(userId);
      setSuccessMsg(`الرمز السري الجديد (مرة واحدة): ${result.static_pin}`);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setResettingPin(null);
    }
  };

  const handleReset2fa = async (userId: number) => {
    if (!isAdmin) return;
    setResetting2fa(userId);
    setErrorMsg(null);
    try {
      const result = await reset2fa(userId);
      setSuccessMsg(
        `تم تصفير Google Authenticator للحساب #${userId}. يمكن للمستخدم إعادة إعداده عند تسجيل الدخول.${
          result.static_pin ? ` (الرمز المؤقت: ${result.static_pin})` : ''
        }`
      );
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setResetting2fa(null);
    }
  };

  const handleUnlock = async (userId: number) => {
    setUnlocking(userId);
    setErrorMsg(null);
    try {
      await unlockUser(userId);
      setSuccessMsg('تم فك قفل الحساب.');
      await loadUsers();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setUnlocking(null);
    }
  };

  const handleToggleStatus = async (userId: number, currentActive: boolean) => {
    setToggling(userId);
    setErrorMsg(null);
    try {
      await updateUserStatus(userId, !currentActive);
      setSuccessMsg(currentActive ? 'تم تعطيل الحساب.' : 'تم تفعيل الحساب.');
      await loadUsers();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setToggling(null);
    }
  };

  const handleResetPassword = async () => {
    if (!actionUser || !newPassword.trim()) {
      setErrorMsg('كلمة السر الجديدة مطلوبة.');
      return;
    }
    setCreating(true);
    setErrorMsg(null);
    try {
      await resetPassword(actionUser, { new_password: newPassword });
      setSuccessMsg('تم إعادة تعيين كلمة السر بنجاح.');
      setShowPasswordReset(false);
      setActionUser(null);
      setNewPassword('');
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setCreating(false);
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
        <div className="p-3 rounded-xl bg-green-50 border-2 border-green-300 text-green-900 text-xs flex items-start gap-2 font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-green-700" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Users List */}
      <div className="bg-white border-2 border-[#BBA168]/40 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <User className="w-5 h-5 text-[#9E824C]" />
            <h3 className="text-sm font-extrabold text-[#0B2E25]">
              {isAdmin ? 'قائمة المستخدمين' : 'حسابات موظفي الفرعية'} ({filteredUsers.length}
              {hasActiveFilter ? ` من أصل ${users.length}` : ''})
            </h3>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAdmin ? 'إضافة مستخدم' : 'إنشاء حساب موظف'}</span>
          </button>
        </div>

        {/* Search & Filters Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 bg-[#FAF7F0] p-3 rounded-xl border border-[#BBA168]/40">
          <div className={`relative ${isAdmin ? 'lg:col-span-6' : 'lg:col-span-8'}`}>
            <Search className="w-4 h-4 text-[#9E824C] absolute right-3 top-2.5" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="ابحث برقم الهاتف، اسم الموظف، الكود الوظيفي، أو رقم الحساب..."
              className="w-full pr-9 pl-8 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#0B2E25] focus:outline-none text-xs font-semibold"
            />
            {userSearch && (
              <button
                type="button"
                onClick={() => setUserSearch('')}
                className="absolute left-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="مسح البحث"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {isAdmin && (
            <div className="lg:col-span-3">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#0B2E25] focus:outline-none text-xs font-bold"
              >
                <option value="">كل الأدوار</option>
                <option value="CENTRAL_ADMIN">مسؤول النظام</option>
                <option value="CENTRAL_HR">موارد بشرية مركزية</option>
                <option value="MANAGER">مدير وحدة / موافق مباشر</option>
                <option value="DIRECTORATE_HR">موارد بشرية فرعية</option>
                <option value="EMPLOYEE">موظف</option>
              </select>
            </div>
          )}

          <div className={`${isAdmin ? 'lg:col-span-3' : 'lg:col-span-4'} flex gap-2`}>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'active' | 'inactive' | 'locked')
              }
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#0B2E25] focus:outline-none text-xs font-bold"
            >
              <option value="all">كل الحالات</option>
              <option value="active">النشطة فقط</option>
              <option value="inactive">المعطّلة فقط</option>
              <option value="locked">المقفولة فقط</option>
            </select>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setUserSearch('');
                  setRoleFilter('');
                  setStatusFilter('all');
                }}
                className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer"
                title="إعادة ضبط الفلاتر"
              >
                مسح
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="bg-[#FAF7F0] border border-[#BBA168]/30 rounded-xl p-6 text-center text-xs text-slate-500">
            {users.length === 0
              ? 'لا توجد حسابات مستخدم بعد.'
              : 'لا توجد حسابات مطابقة لنتيجة البحث.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#BBA168]/30">
            <table className="w-full text-xs text-right bg-white">
              <thead className="bg-[#0B2E25] text-[#CEB682]">
                <tr>
                  <th className="px-3 py-2.5 font-bold">#</th>
                  <th className="px-3 py-2.5 font-bold">رقم الهاتف</th>
                  <th className="px-3 py-2.5 font-bold">الموظف المرتبط</th>
                  <th className="px-3 py-2.5 font-bold">الأدوار</th>
                  <th className="px-3 py-2.5 font-bold">الحالة</th>
                  <th className="px-3 py-2.5 font-bold">مقفل حتى</th>
                  <th className="px-3 py-2.5 font-bold">آخر دخول</th>
                  <th className="px-3 py-2.5 font-bold">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u, idx) => {
                  const linkedEmp = u.employee_id ? employeeMap.get(u.employee_id) : undefined;
                  const empName = u.employee_name || linkedEmp?.full_name_spaced;
                  const empCode = u.employee_code || linkedEmp?.employee_code;
                  return (
                    <tr key={u.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF7F0]'}>
                      <td className="px-3 py-2 font-mono">{u.id}</td>
                      <td className="px-3 py-2 font-mono font-bold text-[#0B2E25]" dir="ltr">
                        {u.phone_number}
                      </td>
                      <td className="px-3 py-2">
                        {empName ? (
                          <div>
                            <span className="font-bold text-[#0B2E25]">{empName}</span>
                            {empCode && (
                              <span className="text-[10px] text-slate-500 font-mono mr-1.5">
                                ({empCode})
                              </span>
                            )}
                          </div>
                        ) : u.employee_id ? (
                          <span className="font-mono text-slate-600">#{u.employee_id}</span>
                        ) : (
                          <span className="text-slate-400">حساب إداري</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {u.roles.map((r) => (
                            <span
                              key={r}
                              className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800"
                            >
                              {roleLabel(r)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.is_active
                              ? 'bg-green-100 text-green-800'
                              : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {u.is_active ? 'نشط' : 'معطل'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-500 text-[10px]">
                        {u.locked_until
                          ? new Date(u.locked_until).toLocaleString('ar')
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-500 text-[10px]">
                        {u.last_login_at
                          ? new Date(u.last_login_at).toLocaleString('ar')
                          : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex gap-1 flex-wrap">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openScopes(u)}
                              className="px-1.5 py-1 rounded bg-indigo-700 text-white text-[10px] font-bold hover:bg-indigo-800 cursor-pointer"
                              title="إدارة النطاقات والصلاحيات"
                            >
                              <Shield className="w-3 h-3 inline" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setActionUser(u.id);
                              setShowPasswordReset(true);
                              setNewPassword('');
                            }}
                            className="px-1.5 py-1 rounded bg-orange-600 text-white text-[10px] font-bold hover:bg-orange-700 cursor-pointer"
                            title="إعادة تعيين كلمة السر"
                          >
                            <Key className="w-3 h-3 inline" />
                          </button>
                          <button
                            type="button"
                            disabled={resettingPin === u.id}
                            onClick={() => handleResetPin(u.id)}
                            className="px-1.5 py-1 rounded bg-cyan-600 text-white text-[10px] font-bold hover:bg-cyan-700 disabled:opacity-50 cursor-pointer"
                            title="إعادة تعيين الرمز السري (PIN)"
                          >
                            <RefreshCw className="w-3 h-3 inline" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              disabled={resetting2fa === u.id}
                              onClick={() => handleReset2fa(u.id)}
                              className="px-1.5 py-1 rounded bg-purple-700 text-white text-[10px] font-bold hover:bg-purple-800 disabled:opacity-50 cursor-pointer"
                              title="إعادة ضبط Google Authenticator (2FA)"
                            >
                              2FA
                            </button>
                          )}
                          {u.locked_until && (
                            <button
                              type="button"
                              disabled={unlocking === u.id}
                              onClick={() => handleUnlock(u.id)}
                              className="px-1.5 py-1 rounded bg-lime-600 text-white text-[10px] font-bold hover:bg-lime-700 disabled:opacity-50 cursor-pointer"
                              title="فك قفل الحساب"
                            >
                              <LockOpen className="w-3 h-3 inline" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={toggling === u.id}
                            onClick={() => handleToggleStatus(u.id, u.is_active)}
                            className={`px-1.5 py-1 rounded text-white text-[10px] font-bold disabled:opacity-50 cursor-pointer ${
                              u.is_active
                                ? 'bg-red-600 hover:bg-red-700'
                                : 'bg-green-600 hover:bg-green-700'
                            }`}
                            title={u.is_active ? 'تعطيل الحساب' : 'تفعيل الحساب'}
                          >
                            {u.is_active ? (
                              <Lock className="w-3 h-3 inline" />
                            ) : (
                              <LockOpen className="w-3 h-3 inline" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create User Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-[#0B2E25]">
                {isAdmin ? 'إنشاء حساب جديد' : 'إنشاء حساب موظف'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-[#0B2E25] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {createdPin && (
              <div className="p-3 rounded-xl bg-green-50 border border-green-300 text-green-900 text-xs font-bold">
                ✓ الحساب جاهز! الرمز السري (مرة واحدة فقط):{' '}
                <span className="font-mono">{createdPin}</span>
              </div>
            )}

            {isAdmin ? (
              <div className="flex gap-3">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#0B2E25] cursor-pointer">
                  <input
                    type="radio"
                    checked={createType === 'employee'}
                    onChange={() => {
                      setCreateType('employee');
                      setEmpResults([]);
                    }}
                    className="accent-[#0B2E25]"
                  />
                  حساب موظف
                </label>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#0B2E25] cursor-pointer">
                  <input
                    type="radio"
                    checked={createType === 'staff'}
                    onChange={() => {
                      setCreateType('staff');
                      setEmpResults([]);
                    }}
                    className="accent-[#0B2E25]"
                  />
                  حساب إداري / HR
                </label>
              </div>
            ) : (
              <p className="text-[11px] font-semibold text-slate-600 bg-[#FAF7F0] border border-[#BBA168]/40 rounded-xl px-3 py-2">
                إنشاء حساب دخول لموظف ضمن نطاق فرعيتك فقط.
              </p>
            )}

            {!isAdmin || createType === 'employee' ? (
              <div>
                <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                  اختر الموظف *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    placeholder="ابحث بالاسم أو الكود أو الرقم الوطني أو الهاتف أو البصمة..."
                    className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                  />
                  {empSearch.trim() && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border-2 border-[#BBA168] rounded-xl max-h-48 overflow-y-auto z-20 shadow-md">
                      {empSearching ? (
                        <div className="px-3 py-2.5 text-center text-xs text-slate-500">
                          جاري البحث...
                        </div>
                      ) : empResults.length === 0 ? (
                        <div className="px-3 py-2.5 text-center text-xs text-slate-500">
                          لا يوجد موظف مطابق لـ «{empSearch.trim()}»
                        </div>
                      ) : (
                        empResults.map((e) => (
                          <button
                            key={e.id}
                            type="button"
                            onClick={() => {
                              setSelectedEmp(e);
                              setEmpSearch('');
                              setEmpResults([]);
                            }}
                            className="w-full px-3 py-2 text-right text-xs hover:bg-[#FAF7F0] border-b border-[#BBA168]/20 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-bold text-[#0B2E25]">
                              {e.full_name_spaced}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono shrink-0">
                              {e.employee_code || e.phone_number || `#${e.id}`}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
                {selectedEmp && (
                  <div className="mt-2 p-2 bg-[#FAF7F0] rounded-lg text-xs flex items-center justify-between">
                    <span>
                      <span className="font-bold">{selectedEmp.full_name_spaced}</span> -{' '}
                      {selectedEmp.employee_code || selectedEmp.phone_number || `#${selectedEmp.id}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedEmp(null)}
                      className="text-red-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                    رقم الهاتف *
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(toAsciiDigits(e.target.value))}
                    className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                    الدور *
                  </label>
                  <select
                    value={staffRole}
                    onChange={(e) =>
                      setStaffRole(
                        e.target.value as 'CENTRAL_ADMIN' | 'CENTRAL_HR' | 'DIRECTORATE_HR'
                      )
                    }
                    className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
                  >
                    <option value="CENTRAL_ADMIN">مسؤول النظام</option>
                    <option value="CENTRAL_HR">الموارد البشرية المركزية</option>
                    <option value="DIRECTORATE_HR">موارد بشرية فرعية</option>
                  </select>
                </div>

                {staffRole === 'DIRECTORATE_HR' && (
                  <div className="bg-[#FAF7F0] border border-[#BBA168]/50 rounded-xl p-3 space-y-2.5">
                    <p className="text-xs font-extrabold text-[#0B2E25]">
                      تحديد الفرعية (إلزامي لـ HR الفرعي) *
                    </p>
                    <div>
                      <label className="block text-xs font-bold mb-1 text-[#0B2E25]">
                        المديرية / الوحدة التنظيمية
                      </label>
                      <select
                        value={staffOrgUnit}
                        onChange={(e) => {
                          setStaffOrgUnit(e.target.value);
                          if (e.target.value) setStaffGov('');
                        }}
                        className="w-full px-2.5 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
                      >
                        <option value="">— اختر المديرية الفرعية —</option>
                        {orgUnits.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name_ar}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1 text-[#0B2E25]">
                        أو حسب المحافظة
                      </label>
                      <select
                        value={staffGov}
                        onChange={(e) => {
                          setStaffGov(e.target.value);
                          if (e.target.value) setStaffOrgUnit('');
                        }}
                        className="w-full px-2.5 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs bg-white focus:border-[#9E824C] focus:outline-none"
                      >
                        <option value="">— اختر المحافظة —</option>
                        {governorates.map((g) => (
                          <option key={g.code} value={g.code}>
                            {g.name_ar}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-center gap-1.5 text-xs font-bold text-[#0B2E25] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={staffIncludeSub}
                        onChange={(e) => setStaffIncludeSub(e.target.checked)}
                        className="accent-[#0B2E25]"
                      />
                      يشمل الوحدات الفرعية التابعة لها
                    </label>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                كلمة السر (8 أحرف فأكثر) *
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleCreate}
                disabled={creating}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {creating ? 'جاري الإنشاء...' : 'إنشاء'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scopes Modal (CENTRAL_ADMIN only) */}
      {isAdmin && scopesUser && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-[#0B2E25]">
                صلاحيات {scopesUser.phone_number}
              </h3>
              <button
                type="button"
                onClick={() => setScopesUser(null)}
                className="text-slate-400 hover:text-[#0B2E25] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {scopesLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="w-6 h-6 border-3 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin" />
              </div>
            ) : userScopes.length === 0 ? (
              <div className="bg-[#FAF7F0] border border-[#BBA168]/30 rounded-lg p-3 text-xs text-slate-500 text-center">
                لا توجد صلاحيات محددة بعد.
              </div>
            ) : (
              <div className="space-y-2">
                {userScopes.map((s) => (
                  <div
                    key={s.id}
                    className="bg-[#FAF7F0] border border-[#BBA168]/30 rounded-lg p-2 flex items-start justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold">
                        {s.org_unit_id
                          ? orgUnits.find((o) => o.id === s.org_unit_id)?.name_ar ||
                            `الوحدة #${s.org_unit_id}`
                          : governorates.find((g) => g.code === s.governorate_code)?.name_ar ||
                            s.governorate_code}
                      </p>
                      {s.include_sub_units && (
                        <p className="text-slate-500">يشمل الوحدات الفرعية</p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={deletingScopeId === s.id}
                      onClick={() => handleRemoveScope(s.id)}
                      className="px-1.5 py-0.5 rounded bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-[#BBA168]/30 pt-4 space-y-2">
              <p className="text-xs font-bold text-[#0B2E25]">إضافة صلاحية جديدة</p>
              <div>
                <label className="block text-xs font-bold mb-1 text-[#0B2E25]">
                  وحدة تنظيمية (أو اترك فارغ)
                </label>
                <select
                  value={scopeOrgUnit}
                  onChange={(e) => {
                    setScopeOrgUnit(e.target.value);
                    if (e.target.value) setScopeGov('');
                  }}
                  className="w-full px-2 py-1.5 border-2 border-[#BBA168]/40 rounded-lg text-xs bg-white focus:border-[#9E824C] focus:outline-none"
                >
                  <option value="">— بدون وحدة تنظيمية —</option>
                  {orgUnits.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name_ar}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1 text-[#0B2E25]">
                  محافظة (أو اترك فارغ)
                </label>
                <select
                  value={scopeGov}
                  onChange={(e) => {
                    setScopeGov(e.target.value);
                    if (e.target.value) setScopeOrgUnit('');
                  }}
                  className="w-full px-2 py-1.5 border-2 border-[#BBA168]/40 rounded-lg text-xs bg-white focus:border-[#9E824C] focus:outline-none"
                >
                  <option value="">— بدون محافظة —</option>
                  {governorates.map((g) => (
                    <option key={g.code} value={g.code}>
                      {g.name_ar}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#0B2E25]">
                <input
                  type="checkbox"
                  checked={scopeIncludeSub}
                  onChange={(e) => setScopeIncludeSub(e.target.checked)}
                  className="accent-[#0B2E25]"
                />
                يشمل الوحدات الفرعية
              </label>
              <button
                type="button"
                disabled={addingScopeTo === scopesUser.id || (!scopeOrgUnit && !scopeGov)}
                onClick={handleAddScope}
                className="w-full px-3 py-2 rounded-lg bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {addingScopeTo === scopesUser.id ? 'جاري الإضافة...' : 'إضافة صلاحية'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {showPasswordReset && actionUser && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-sm w-full space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-[#0B2E25]">
                إعادة تعيين كلمة السر
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowPasswordReset(false);
                  setActionUser(null);
                }}
                className="text-slate-400 hover:text-[#0B2E25] cursor-pointer"
              >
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
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                كلمة السر الجديدة (8 أحرف فأكثر) *
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs focus:border-[#9E824C] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowPasswordReset(false);
                  setActionUser(null);
                }}
                className="px-5 py-2 rounded-xl border-2 border-[#BBA168]/60 text-[#0B2E25] hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleResetPassword}
                disabled={creating}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {creating ? 'جاري الحفظ...' : 'حفظ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}