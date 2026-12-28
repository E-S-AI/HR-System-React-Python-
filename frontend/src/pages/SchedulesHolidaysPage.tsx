import { useState } from 'react';
import { Clock4 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { WorkSchedulesTab } from '../components/schedules/WorkSchedulesTab';
import { PublicHolidaysTab } from '../components/schedules/PublicHolidaysTab';
import { LeavePolicyTab } from '../components/schedules/LeavePolicyTab';

type TabKey = 'schedules' | 'holidays' | 'policy';

export function SchedulesHolidaysPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('CENTRAL_ADMIN');
  const [activeTab, setActiveTab] = useState<TabKey>('schedules');

  const tabs: Array<{ key: TabKey; label: string; visible: boolean }> = [
    { key: 'schedules', label: 'جداول الدوام الرسمية', visible: true },
    { key: 'holidays', label: 'العطل الرسمية', visible: true },
    { key: 'policy', label: 'سياسة الإجازات والشرائح', visible: isAdmin },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 border-b-2 border-[#BBA168] pb-3">
        <Clock4 className="w-7 h-7 text-[#9E824C]" />
        <h1 className="text-2xl font-extrabold text-[#0B2E25]">
          أوقات الدوام والعطل وسياسة الإجازات
        </h1>
      </div>

      <div className="flex flex-wrap gap-2 border-b-2 border-[#BBA168]/30 pb-2">
        {tabs
          .filter((t) => t.visible)
          .map((tab) => (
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

      <div className="bg-[#F8F7F3] rounded-2xl p-5 min-h-[400px]">
        {activeTab === 'schedules' && <WorkSchedulesTab />}
        {activeTab === 'holidays' && <PublicHolidaysTab />}
        {activeTab === 'policy' && isAdmin && <LeavePolicyTab />}
      </div>
    </div>
  );
}