import { useState } from 'react';
import { Calendar } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MyLeavesTab } from '../components/leaves/MyLeavesTab';
import { HrRequestsTab } from '../components/leaves/HrRequestsTab';
import { BalancesTab } from '../components/leaves/BalancesTab';
import { LeaveFormsTab } from '../components/leaves/LeaveFormsTab';

type TabKey = 'myLeaves' | 'hrRequests' | 'balances' | 'forms';

export function LeavesPage() {
  const { user, hasRole } = useAuth();

  const isEmployee = user?.employee_id !== null;
  const isHR = hasRole('CENTRAL_ADMIN', 'CENTRAL_HR', 'DIRECTORATE_HR');

  // Default tab: if employee → myLeaves; if HR → hrRequests
  const [activeTab, setActiveTab] = useState<TabKey>(
    isEmployee ? 'myLeaves' : isHR ? 'hrRequests' : 'forms'
  );

  const tabs: Array<{ key: TabKey; label: string; visible: boolean }> = [
    { key: 'myLeaves', label: 'إجازاتي وأرصدتي', visible: isEmployee },
    { key: 'hrRequests', label: 'طلبات الموظفين', visible: isHR },
    { key: 'balances', label: 'الأرصدة والحركات', visible: isHR },
    { key: 'forms', label: 'النماذج الورقية', visible: true },
  ];

  const visibleTabs = tabs.filter((t) => t.visible);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 border-b-2 border-[#BBA168] pb-3">
        <Calendar className="w-7 h-7 text-[#9E824C]" />
        <h1 className="text-2xl font-extrabold text-[#0B2E25]">
          الإجازات والأرصدة والنماذج الورقية
        </h1>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b-2 border-[#BBA168]/30 pb-2">
        {visibleTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-5 py-2.5 rounded-t-xl text-xs font-bold transition-colors ${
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
        {activeTab === 'forms' && <LeaveFormsTab />}
      </div>
    </div>
  );
}
