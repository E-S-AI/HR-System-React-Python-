import { useState } from 'react';
import {
  Calendar,
  UserRound,
  Building2,
  Briefcase,
  CalendarClock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MyLeavesTab } from '../components/leaves/MyLeavesTab';
import { HrRequestsTab } from '../components/leaves/HrRequestsTab';
import { BalancesTab } from '../components/leaves/BalancesTab';
import { LeaveFormsTab } from '../components/leaves/LeaveFormsTab';

type TabKey = 'myLeaves' | 'hrRequests' | 'balances' | 'forms';

function formatDateDisplay(iso?: string | null): string {
  if (!iso) return '—';
  return iso.slice(0, 10).replaceAll('-', '/');
}

export function LeavesPage() {
  const { user, hasRole } = useAuth();

  const isEmployee = user?.employee_id !== null && user?.employee_id !== undefined;
  const isHR = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR', 'DIRECTORATE_HR');
  const isCentral = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR');
  // النماذج الورقية تظهر للإدارة المركزية وللموظف العادي فقط (مخفية عن HR الفرعيات)
  const canSeeForms = isCentral || !isHR;

  // Default tab: if employee → myLeaves; if HR → hrRequests
  const [activeTab, setActiveTab] = useState<TabKey>(
    isEmployee ? 'myLeaves' : isHR ? 'hrRequests' : 'forms'
  );

  const tabs: Array<{ key: TabKey; label: string; visible: boolean }> = [
    { key: 'myLeaves', label: 'إجازاتي وأرصدتي', visible: isEmployee },
    { key: 'hrRequests', label: 'طلبات الموظفين', visible: isHR },
    { key: 'balances', label: 'الأرصدة والحركات', visible: isHR },
    { key: 'forms', label: 'النماذج الورقية', visible: canSeeForms },
  ];

  const visibleTabs = tabs.filter((t) => t.visible);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 border-b-2 border-[#BBA168] pb-3">
        <Calendar className="w-7 h-7 text-[#9E824C]" />
        <h1 className="text-2xl font-extrabold text-[#0B2E25]">
          {canSeeForms ? 'الإجازات والأرصدة والنماذج الورقية' : 'الإجازات والأرصدة'}
        </h1>
      </div>

      {/* بطاقة المعلومات الوظيفية المختصرة للموظف */}
      {isEmployee && user && (
        <div className="bg-white rounded-2xl border-2 border-[#BBA168]/60 shadow-xs overflow-hidden">
          <div className="bg-gradient-to-l from-[#0B2E25] to-[#114235] px-5 py-2.5 flex items-center justify-between text-[#CEB682]">
            <span className="text-xs font-bold flex items-center gap-2">
              <UserRound className="w-4 h-4" />
              <span>بطاقة البيانات الوظيفية للموظف</span>
            </span>
            {user.phone_number && (
              <span className="text-[11px] font-semibold text-[#CEB682]/85" dir="ltr">
                {user.phone_number}
              </span>
            )}
          </div>

          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 bg-[#FAF7F0]/60">
            <div className="bg-white rounded-xl border border-[#BBA168]/35 p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#0B2E25]/10 text-[#0B2E25] flex items-center justify-center shrink-0">
                <UserRound className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">الاسم الثلاثي</p>
                <p className="text-sm font-extrabold text-[#0B2E25] mt-0.5 truncate">
                  {user.full_name || '—'}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#BBA168]/35 p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#BBA168]/20 text-[#9E824C] flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">
                  المستوى التنظيمي الثالث
                </p>
                <p className="text-sm font-extrabold text-[#0B2E25] mt-0.5 truncate">
                  {user.org_level_3 || user.org_unit_name || '—'}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#BBA168]/35 p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#0B2E25]/10 text-[#0B2E25] flex items-center justify-center shrink-0">
                <Briefcase className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">مسمى العمل</p>
                <p className="text-sm font-extrabold text-[#0B2E25] mt-0.5 truncate">
                  {user.job_title_name || '—'}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#BBA168]/35 p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#BBA168]/20 text-[#9E824C] flex items-center justify-center shrink-0">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">تاريخ المباشرة</p>
                <p
                  className="text-sm font-extrabold text-[#0B2E25] mt-0.5 text-right"
                  dir="ltr"
                >
                  {formatDateDisplay(user.work_start_date)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b-2 border-[#BBA168]/30 pb-2">
        {visibleTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-5 py-2.5 rounded-t-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === tab.key
                ? 'bg-[#0B2E25] text-[#CEB682] border-2 border-b-0 border-[#BBA168]'
                : 'bg-[#FAF7F0] text-[#0B2E25] hover:bg-[#F4EFE2] border-2 border-transparent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="bg-[#F8F7F3] rounded-2xl p-5 min-h-[400px]">
        {activeTab === 'myLeaves' && isEmployee && user?.employee_id && (
          <MyLeavesTab employeeId={user.employee_id} />
        )}
        {activeTab === 'hrRequests' && isHR && <HrRequestsTab />}
        {activeTab === 'balances' && isHR && <BalancesTab />}
        {activeTab === 'forms' && canSeeForms && <LeaveFormsTab />}
      </div>
    </div>
  );
}