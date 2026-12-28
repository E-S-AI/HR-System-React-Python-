import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Network,
  CalendarCheck2,
  Fingerprint,
  Clock4,
  ShieldCheck,
  FileSpreadsheet,
  BookOpenText,
  LogOut,
  Menu,
  X,
  UserCircle2,
  ChevronLeft,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLabels } from '../context/LabelsContext';
import { BrandLogo } from './BrandLogo';
import { MinistryFooter, MinistryWatermark } from './MinistryFooter';

interface NavItem {
  to: string;
  label: string;
  branchLabel?: string;
  icon: typeof LayoutDashboard;
  roles: string[];
  requiresEmployee?: boolean;
}

const HR_ROLES = ['CENTRAL_ADMIN', 'CENTRAL_HR', 'DIRECTORATE_HR'];
const ROLE_PRIORITY = ['CENTRAL_ADMIN', 'CENTRAL_HR', 'DIRECTORATE_HR', 'MANAGER', 'EMPLOYEE'];

const NAV_ITEMS: NavItem[] = [
  {
    to: '/',
    label: 'لوحة القيادة المركزية',
    branchLabel: 'لوحة قيادة الفرعية',
    icon: LayoutDashboard,
    roles: HR_ROLES,
  },
  {
    to: '/employees',
    label: 'شؤون الموظفين والذاتية',
    icon: Users,
    roles: HR_ROLES,
  },
  {
    to: '/org-units',
    label: 'الهيكل التنظيمي',
    icon: Network,
    roles: HR_ROLES,
  },
  {
    to: '/imports-exports',
    label: 'الاستيراد والتصدير (Excel)',
    icon: FileSpreadsheet,
    roles: HR_ROLES,
  },
  {
    to: '/leaves',
    label: 'الإجازات والأرصدة والنماذج',
    branchLabel: 'الإجازات والأرصدة',
    icon: CalendarCheck2,
    roles: [...HR_ROLES, 'MANAGER', 'EMPLOYEE'],
  },
  {
    to: '/my-attendance',
    label: 'تقرير بصمتي',
    icon: Fingerprint,
    roles: [...HR_ROLES, 'MANAGER', 'EMPLOYEE'],
    requiresEmployee: true,
  },
  {
    to: '/documents',
    label: 'السياسات والقرارات والتعاميم',
    icon: BookOpenText,
    roles: [...HR_ROLES, 'MANAGER', 'EMPLOYEE'],
  },
  {
    to: '/attendance',
    label: 'الحضور والبصمة الذكية',
    icon: Fingerprint,
    roles: HR_ROLES,
  },
  {
    to: '/schedules-holidays',
    label: 'أوقات الدوام والعطل والسياسة',
    icon: Clock4,
    roles: ['CENTRAL_ADMIN', 'CENTRAL_HR'],
  },
  {
    to: '/admin-security',
    label: 'المستخدمون وسجل التدقيق',
    branchLabel: 'إدارة حسابات الموظفين',
    icon: ShieldCheck,
    roles: HR_ROLES,
  },
];

export function Layout() {
  const { user, logout, hasRole } = useAuth();
  const { getLabel } = useLabels();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const hasEmployeeProfile = user?.employee_id !== null && user?.employee_id !== undefined;
  const visibleNavItems = NAV_ITEMS.filter(
    (item) =>
      hasRole(...item.roles) && (!item.requiresEmployee || hasEmployeeProfile)
  );
  const primaryRole =
    ROLE_PRIORITY.find((r) => user?.roles?.includes(r)) || user?.roles?.[0] || 'EMPLOYEE';
  const usesOtpPortal = hasRole(...HR_ROLES, 'MANAGER');
  const isBranchOnly = !hasRole('CENTRAL_ADMIN', 'CENTRAL_HR') && hasRole('DIRECTORATE_HR');

  const handleLogout = () => {
    logout();
    navigate(usesOtpPortal ? '/admin/login' : '/login', { replace: true });
  };

  return (
    <div className="min-h-screen flex bg-[#F8F7F3] text-[#0B2E25]" dir="rtl">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* القائمة الجانبية */}
      <aside
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
        className={`fixed inset-y-0 right-0 z-50 w-72 bg-[#0B2E25] text-white border-l-2 border-[#BBA168] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="p-4 border-b border-[#BBA168]/25 bg-[#061F18]/60 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 flex justify-center">
              <BrandLogo variant="dark" size="md" />
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-[#CEB682] hover:text-white p-1.5 rounded-lg bg-white/10"
              aria-label="إغلاق القائمة"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <p className="text-[11px] text-[#CEB682] font-bold text-center">
            {isBranchOnly ? 'نظام الموارد البشرية — بوابة الفرعية' : 'نظام الموارد البشرية المركزي'}
          </p>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-[#BBA168] text-[#061F18] font-bold shadow-sm'
                      : 'text-slate-200 hover:bg-[#114235] hover:text-[#CEB682]'
                  }`
                }
              >
                <div className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{isBranchOnly && item.branchLabel ? item.branchLabel : item.label}</span>
                </div>
                <ChevronLeft className="w-3.5 h-3.5 opacity-60" />
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#BBA168]/25 bg-[#061F18]/60 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#114235] border border-[#BBA168] flex items-center justify-center text-[#CEB682]">
              <UserCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">
                {user?.full_name || `مستخدم (${user?.phone_number})`}
              </p>
              <p className="text-[11px] text-[#CEB682] truncate">
                {getLabel('roles', primaryRole)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold bg-red-950/60 hover:bg-red-900 text-red-200 border border-red-800/50 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج الآمن</span>
          </button>
        </div>
      </aside>

      {/* منطقة المحتوى الرئيسية */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen relative">
        <MinistryWatermark />

        {/* الشريط العلوي مع احترام المسافة الآمنة للـ Dynamic Island في iOS */}
        <header
          style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
          className="bg-white/95 backdrop-blur-xs border-b-2 border-[#BBA168]/40 px-4 sm:px-6 pb-2.5 flex items-center justify-between sticky top-0 z-20 shadow-xs"
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/60 text-[#0B2E25] hover:bg-[#F4EFE2] active:scale-95 transition"
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            <BrandLogo variant="light" size="sm" />
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {user?.governorate_code && (
              <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]">
                النطاق: {user.governorate_code}
              </span>
            )}
            <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold bg-[#0B2E25] text-[#CEB682] border border-[#BBA168]">
              {getLabel('roles', primaryRole)}
            </span>
          </div>
        </header>

        <main className="relative z-10 flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>

        <MinistryFooter />
      </div>
    </div>
  );
}