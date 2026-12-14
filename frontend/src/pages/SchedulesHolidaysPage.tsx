import { useState } from 'react';
import { Clock4 } from 'lucide-react';
import { WorkSchedulesTab } from '../components/schedules/WorkSchedulesTab';
import { PublicHolidaysTab } from '../components/schedules/PublicHolidaysTab';

type TabKey = 'schedules' | 'holidays';

export function SchedulesHolidaysPage() {
  const [activeTab, setActiveTab] = useState<TabKey>('schedules');

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'schedules', label: 'جداول الدوام الرسمية' },
    { key: 'holidays', label: 'العطل الرسمية' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 border-b-2 border-[#BBA168] pb-3">
        <Clock4 className="w-7 h-7 text-[#9E824C]" />
        <h1 className="text-2xl font-extrabold text-[#0B2E25]">
          أوقات الدوام والعطل الرسمية
        </h1>
      </div>

      <div className="flex flex-wrap gap-2 border-b-2 border-[#BBA168]/30 pb-2">
        {tabs.map((tab) => (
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

      <div className="bg-[#F8F7F3] rounded-2xl p-5 min-h-[400px]">
        {activeTab === 'schedules' && <WorkSchedulesTab />}
        {activeTab === 'holidays' && <PublicHolidaysTab />}
      </div>
    </div>
  );
}
