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
  Download,
  Phone,
  Trash2,
  User,
  Users,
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
  bulkCreateEmployeeAccounts,
  deleteUserAccount,
  downloadBase64Excel,
  unlockUser,
  updateUserPhone,
  updateUserStatus,
} from '../../services/admin';
import { fetchEmployees } from '../../services/employees';
import { fetchOrgUnits, fetchGovernorates } from '../../services/lookups';
import type { BulkUserCreateResult, UserRead } from '../../types/admin';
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
  const { user: currentUser, hasRole } = useAuth();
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

  // Edit phone modal
  const [phoneModalUser, setPhoneModalUser] = useState<UserRow | null>(null);
  const [editPhoneValue, setEditPhoneValue] = useState('');
  const [syncEmployeePhone, setSyncEmployeePhone] = useState(true);
  const [savingPhone, setSavingPhone] = useState(false);

  // Delete user modal
  const [deleteModalUser, setDeleteModalUser] = useState<UserRow | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);

  // Bulk create modal
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkPasswordMode, setBulkPasswordMode] = useState<'random' | 'shared'>('random');
  const [bulkSharedPassword, setBulkSharedPassword] = useState('');
  const [bulkGov, setBulkGov] = useState('');
  const [bulkOrgUnit, setBulkOrgUnit] = useState('');
  const [bulkIncludeSub, setBulkIncludeSub] = useState(true);
  const [bulkLimit, setBulkLimit] = useState(500);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkResult, setBulkResult] = useState<BulkUserCreateResult | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const u = await fetchUsers(0, 500);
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

  const openPhoneModal = (u: UserRow) => {
    setPhoneModalUser(u);
    setEditPhoneValue(u.phone_number);
    setSyncEmployeePhone(true);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSavePhone = async () => {
    if (!phoneModalUser) return;
    const clean = toAsciiDigits(editPhoneValue).trim();
    if (clean.length < 7) {
      setErrorMsg('يرجى إدخال رقم هاتف صالح (7 أرقام على الأقل).');
      return;
    }
    setSavingPhone(true);
    setErrorMsg(null);
    try {
      await updateUserPhone(phoneModalUser.id, {
        phone_number: clean,
        sync_employee_phone: syncEmployeePhone,
      });
      setSuccessMsg(`تم تحديث رقم الهاتف للحساب (#${phoneModalUser.id}) إلى ${clean} بنجاح.`);
      setPhoneModalUser(null);
      await loadUsers();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSavingPhone(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteModalUser) return;
    setDeletingUser(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await deleteUserAccount(deleteModalUser.id);
      setSuccessMsg(res.message);
      setDeleteModalUser(null);
      await loadUsers();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setDeletingUser(false);
    }
  };

  const openBulkModal = () => {
    setShowBulkModal(true);
    setBulkPasswordMode('random');
    setBulkSharedPassword('');
    setBulkGov('');
    setBulkOrgUnit('');
    setBulkIncludeSub(true);
    setBulkLimit(500);
    setBulkResult(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const runBulkCreate = async (dryRun: boolean) => {
    if (!dryRun && bulkPasswordMode === 'shared' && bulkSharedPassword.trim().length < 8) {
      setErrorMsg('كلمة المرور الموحدة يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    setBulkRunning(true);
    setErrorMsg(null);
    try {
      const res = await bulkCreateEmployeeAccounts({
        password_mode: bulkPasswordMode,
        shared_password:
          bulkPasswordMode === 'shared' ? bulkSharedPassword.trim() || null : null,
        governorate_code: bulkGov || null,
        org_unit_id: bulkOrgUnit ? Number(bulkOrgUnit) : null,
        include_sub_units: bulkIncludeSub,
        limit: bulkLimit,
        dry_run: dryRun,
      });
      setBulkResult(res);
      if (!dryRun && res.created_count > 0) {
        if (res.excel_base64) {
          downloadBase64Excel(res.excel_base64, res.filename || 'bulk_accounts.xlsx');
        }
        setSuccessMsg(
          `تم إنشاء ${res.created_count} حساب موظف بنجاح وتنزيل ملف Excel ببيانات الدخول.`
        );
        await loadUsers();
      }
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setBulkRunning(false);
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
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={openBulkModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border-2 border-[#BBA168] text-xs font-bold cursor-pointer"
            >
              <Users className="w-4 h-4 text-[#9E824C]" />
              <span>إنشاء حسابات دفعة واحدة</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isAdmin ? 'إضافة مستخدم' : 'إنشاء حساب موظف'}</span>
            </button>
          </div>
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
                <option value="DIRECTORATE_HR">موارد بشرية فرعية</option>
                <option value="MANAGER">مدير وحدة / موافق مباشر</option>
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
                            onClick={() => openPhoneModal(u)}
                            className="px-1.5 py-1 rounded bg-teal-700 text-white text-[10px] font-bold hover:bg-teal-800 cursor-pointer"
                            title="تغيير رقم الهاتف"
                          >
                            <Phone className="w-3 h-3 inline" />
                          </button>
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
                          {currentUser?.id !== u.id && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteModalUser(u);
                                setErrorMsg(null);
                              }}
                              className="px-1.5 py-1 rounded bg-rose-800 text-white text-[10px] font-bold hover:bg-rose-900 cursor-pointer"
                              title="حذف الحساب"
                            >
                              <Trash2 className="w-3 h-3 inline" />
                            </button>
                          )}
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

      {/* Change Phone Modal */}
      {phoneModalUser && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] p-6 max-w-md w-full space-y-4 shadow-xl">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#9E824C]" />
                <h3 className="text-base font-extrabold text-[#0B2E25]">
                  تغيير رقم هاتف الحساب #{phoneModalUser.id}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPhoneModalUser(null)}
                className="text-slate-400 hover:text-[#0B2E25] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40 text-xs space-y-1">
              <div>
                <span className="text-slate-500">صاحب الحساب: </span>
                <strong className="text-[#0B2E25]">
                  {phoneModalUser.employee_name || 'حساب إداري'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">الرقم الحالي: </span>
                <strong className="font-mono" dir="ltr">
                  {phoneModalUser.phone_number}
                </strong>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5 text-[#0B2E25]">
                رقم الهاتف الجديد *
              </label>
              <input
                type="text"
                dir="ltr"
                value={editPhoneValue}
                onChange={(e) => setEditPhoneValue(toAsciiDigits(e.target.value))}
                placeholder="09XXXXXXXX"
                className="w-full px-3 py-2 border-2 border-[#BBA168]/40 rounded-xl text-xs font-mono font-bold text-right focus:border-[#0B2E25] focus:outline-none"
              />
            </div>

            {phoneModalUser.employee_id && (
              <label className="flex items-center gap-2 text-xs font-bold text-[#0B2E25] cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncEmployeePhone}
                  onChange={(e) => setSyncEmployeePhone(e.target.checked)}
                  className="accent-[#0B2E25]"
                />
                <span>تحديث رقم الهاتف في بطاقة الموظف الذاتية أيضاً</span>
              </label>
            )}

            <p className="text-[11px] text-slate-500">
              ملاحظة: تغيير الرقم لا يُلغي كلمة السر ولا تطبيق Google Authenticator؛ يدخل المستخدم بالرقم الجديد مع نفس كلمة السر والرمز.
            </p>

            <div className="flex items-center gap-2 justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPhoneModalUser(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={savingPhone}
                onClick={handleSavePhone}
                className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {savingPhone ? 'جاري الحفظ...' : 'حفظ الرقم الجديد'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete User Modal */}
      {deleteModalUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-red-400 p-6 max-w-md w-full space-y-4 shadow-xl">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-red-800">
                تأكيد حذف الحساب #{deleteModalUser.id}
              </h3>
              <button
                type="button"
                onClick={() => setDeleteModalUser(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-950 space-y-1.5">
              <div>
                <strong>الحساب:</strong>{' '}
                {deleteModalUser.employee_name || 'حساب إداري'} (
                <span className="font-mono" dir="ltr">
                  {deleteModalUser.phone_number}
                </span>
                )
              </div>
              <p className="leading-relaxed">
                • إذا لم يكن للحساب أي عمليات أو سجلات تاريخية سيتم <strong>حذفه نهائياً</strong> من قاعدة البيانات.
              </p>
              <p className="leading-relaxed">
                • وإذا كان مرتبطاً بسجلات تدقيق أو إجازات سابقة سيتم <strong>حذفه منطقياً وفك ارتباطه بالموظف وتحرير رقم الهاتف</strong> بحيث يمكنك إنشاء حساب جديد للموظف أو إعادة استخدام الرقم.
              </p>
            </div>

            <div className="flex items-center gap-2 justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteModalUser(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deletingUser}
                onClick={handleConfirmDeleteUser}
                className="px-5 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {deletingUser ? 'جاري الحذف...' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Create Employee Accounts Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5" />
                <h3 className="text-sm font-extrabold">
                  إنشاء حسابات دفعة واحدة لجميع الموظفين (مع تصدير Excel)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <p className="text-slate-600 leading-relaxed">
                يُنشئ النظام حسابات تلقائياً لجميع الموظفين النشطين على رأس عملهم الذين <strong>ليس لديهم حساب بعد</strong>، ويولّد رمز <strong>PIN</strong> فريداً لكل موظف (ويمنح دور <strong>مدير</strong> تلقائياً لمدراء الوحدات)، ثم يصدّر ملف <strong>Excel</strong> بجميع بيانات الدخول.
              </p>

              {/* الفلاتر */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF7F0] p-3.5 rounded-xl border border-[#BBA168]/40">
                {isAdmin && (
                  <div>
                    <label className="block font-bold text-[#0B2E25] mb-1">
                      تصفية حسب المحافظة (اختياري)
                    </label>
                    <select
                      value={bulkGov}
                      onChange={(e) => {
                        setBulkGov(e.target.value);
                        setBulkResult(null);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                    >
                      <option value="">كل المحافظات</option>
                      {governorates.map((g) => (
                        <option key={g.code} value={g.code}>
                          {g.name_ar} ({g.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-bold text-[#0B2E25] mb-1">
                    تصفية حسب الوحدة التنظيمية (اختياري)
                  </label>
                  <select
                    value={bulkOrgUnit}
                    onChange={(e) => {
                      setBulkOrgUnit(e.target.value);
                      setBulkResult(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    <option value="">كل الوحدات ضمن نطاقي</option>
                    {orgUnits.map((ou) => (
                      <option key={ou.id} value={ou.id}>
                        {ou.name_ar} ({ou.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[#0B2E25] mb-1">
                    طريقة توليد كلمة المرور
                  </label>
                  <select
                    value={bulkPasswordMode}
                    onChange={(e) =>
                      setBulkPasswordMode(e.target.value as 'random' | 'shared')
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
                  >
                    <option value="random">كلمة مرور عشوائية مختلفة لكل موظف (موصى به)</option>
                    <option value="shared">كلمة مرور مبدئية موحّدة لكل الدفعة</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[#0B2E25] mb-1">
                    الحد الأقصى للدفعة الواحدة
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={bulkLimit}
                    onChange={(e) => setBulkLimit(Number(e.target.value) || 500)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
                  />
                </div>

                {bulkPasswordMode === 'shared' && (
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-[#0B2E25] mb-1">
                      كلمة المرور المبدئية الموحّدة (8 أحرف فأكثر) *
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={bulkSharedPassword}
                      onChange={(e) => setBulkSharedPassword(e.target.value)}
                      placeholder="مثال: Moad@2026"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono font-bold text-right"
                    />
                  </div>
                )}

                {bulkOrgUnit && (
                  <label className="sm:col-span-2 flex items-center gap-2 font-bold text-[#0B2E25] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkIncludeSub}
                      onChange={(e) => setBulkIncludeSub(e.target.checked)}
                      className="accent-[#0B2E25]"
                    />
                    <span>شمل جميع الوحدات الفرعية التابعة</span>
                  </label>
                )}
              </div>

              {/* نتيجة المعاينة أو التنفيذ */}
              {bulkResult && (
                <div className="space-y-3">
                  <div
                    className={`p-3.5 rounded-xl border-2 space-y-2 ${
                      bulkResult.dry_run
                        ? 'bg-blue-50 border-blue-300 text-blue-950'
                        : 'bg-emerald-50 border-emerald-400 text-emerald-950'
                    }`}
                  >
                    <div className="font-extrabold text-sm">
                      {bulkResult.dry_run
                        ? 'نتيجة المعاينة (لم يتم الإنشاء بعد):'
                        : 'اكتمل الإنشاء الجماعي بنجاح:'}
                    </div>
                    <div className="flex flex-wrap gap-4 font-bold">
                      <span>المؤهلون للإنشاء: {bulkResult.eligible_count}</span>
                      {!bulkResult.dry_run && (
                        <span>تم إنشاؤهم فعلياً: {bulkResult.created_count}</span>
                      )}
                      <span>المتخطّون: {bulkResult.skipped_count}</span>
                    </div>

                    {!bulkResult.dry_run && bulkResult.excel_base64 && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadBase64Excel(
                            bulkResult.excel_base64!,
                            bulkResult.filename || 'bulk_accounts.xlsx'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] font-bold cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>تنزيل ملف Excel لبيانات الدخول ({bulkResult.filename})</span>
                      </button>
                    )}
                  </div>

                  {bulkResult.skipped.length > 0 && (
                    <div className="border border-amber-300 rounded-xl overflow-hidden">
                      <div className="bg-amber-50 px-3 py-2 font-bold text-amber-950">
                        الموظفون المتخطّون ({bulkResult.skipped_count})
                      </div>
                      <div className="max-h-40 overflow-y-auto divide-y divide-amber-100">
                        {bulkResult.skipped.map((sk) => (
                          <div
                            key={sk.employee_id}
                            className="px-3 py-1.5 flex items-center justify-between gap-2 bg-white"
                          >
                            <span className="font-bold text-[#0B2E25]">
                              {sk.full_name}{' '}
                              {sk.phone_number && (
                                <span className="font-mono text-slate-400" dir="ltr">
                                  ({sk.phone_number})
                                </span>
                              )}
                            </span>
                            <span className="text-amber-800">{sk.reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 flex-wrap">
                <button
                  type="button"
                  disabled={bulkRunning}
                  onClick={() => runBulkCreate(true)}
                  className="px-4 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168] font-bold disabled:opacity-50 cursor-pointer"
                >
                  {bulkRunning ? 'جاري الفحص...' : 'معاينة العدد قبل الإنشاء'}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBulkModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    إغلاق
                  </button>
                  <button
                    type="button"
                    disabled={bulkRunning}
                    onClick={() => {
                      if (
                        !confirm(
                          'سيتم إنشاء الحسابات فوراً وتنزيل ملف Excel يحتوي على كلمات المرور ورموز PIN (تظهر مرة واحدة فقط). هل تريد المتابعة؟'
                        )
                      ) {
                        return;
                      }
                      runBulkCreate(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] font-bold disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {bulkRunning ? 'جاري إنشاء الحسابات...' : 'إنشاء الحسابات وتنزيل Excel'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
