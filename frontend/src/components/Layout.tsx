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
}

const HR_ROLES = ['CENTRAL_ADMIN', 'CENTRAL_HR', 'DIRECTORATE_HR'];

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
    roles: [...HR_ROLES, 'EMPLOYEE'],
  },
  {
    to: '/attendance',
    label: 'الحضور والبصمة الذكية',
    icon: Fingerprint,
    roles: HR_ROLES,
  },
  {
    to: '/schedules-holidays',
    label: 'أوقات الدوام والعطل الرسمية',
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

  const visibleNavItems = NAV_ITEMS.filter((item) => hasRole(...item.roles));
  const primaryRole = user?.roles?.[0] || 'EMPLOYEE';
  const isBranchOnly = !hasRole('CENTRAL_ADMIN', 'CENTRAL_HR') && hasRole('DIRECTORATE_HR');

  const handleLogout = () => {
    const isStaff = hasRole(...HR_ROLES);
    logout();
    navigate(isStaff ? '/admin/login' : '/login', { replace: true });
  };

  return (
    <div className="min-h-screen flex bg-[#F8F7F3] text-[#0B2E25]" dir="rtl">
      {/* خلفية معتمة للموبايل */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* القائمة الجانبية الرسمية باللون الأخضر الزمردي الداكن والخط الذهبي */}
      <aside
        className={`fixed inset-y-0 right-0 z-40 w-72 bg-[#0B2E25] text-white border-l-2 border-[#BBA168] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* رأس القائمة الجانبية بالشعار الرسمي الموحد */}
        <div className="p-4 border-b border-[#BBA168]/25 bg-[#061F18]/60 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 flex justify-center">
              <BrandLogo variant="dark" size="md" />
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-[#CEB682] hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <p className="text-[11px] text-[#CEB682] font-bold text-center">
            {isBranchOnly ? 'نظام الموارد البشرية — بوابة الفرعية' : 'نظام الموارد البشرية المركزي'}
          </p>
        </div>

        {/* روابط التنقل حسب الصلاحيات */}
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

        {/* تذييل القائمة الجانبية: معلومات المستخدم */}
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
        {/* العلامة المائية للشعار في خلفية جميع الصفحات الداخلية */}
        <MinistryWatermark />

        {/* الشريط العلوي (Topbar) */}
        <header className="h-20 bg-white/95 backdrop-blur-xs border-b-2 border-[#BBA168]/40 px-6 flex items-center justify-between sticky top-0 z-20 shadow-xs">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#0B2E25] hover:bg-[#F4EFE2]"
            >
              <Menu className="w-6 h-6" />
            </button>
            <BrandLogo variant="light" size="sm" />
          </div>

          <div className="flex items-center gap-3">
            {user?.governorate_code && (
              <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]">
                النطاق: {user.governorate_code}
              </span>
            )}
            <span className="inline-flex items-center px-3.5 py-1 rounded-full text-xs font-bold bg-[#0B2E25] text-[#CEB682] border border-[#BBA168]">
              {getLabel('roles', primaryRole)}
            </span>
          </div>
        </header>

        {/* محتوى الصفحة */}
        <main className="relative z-10 flex-1 p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>

        {/* التذييل الرسمي بالزخرفة الهندسية في جميع الصفحات الداخلية */}
        <MinistryFooter />
      </div>
    </div>
  );
}