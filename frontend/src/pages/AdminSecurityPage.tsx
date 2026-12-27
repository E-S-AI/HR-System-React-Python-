import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UsersScopesTab } from '../components/admin/UsersScopesTab';
import { AuditLogsTab } from '../components/admin/AuditLogsTab';

type TabKey = 'users' | 'audit';

export function AdminSecurityPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('CENTRAL_ADMIN');
  const [activeTab, setActiveTab] = useState<TabKey>('users');

  const tabs: Array<{ key: TabKey; label: string; visible: boolean }> = [
    {
      key: 'users',
      label: isAdmin ? 'المستخدمون والصلاحيات' : 'حسابات موظفي الفرعية',
      visible: true,
    },
    { key: 'audit', label: 'سجل التدقيق الأمني', visible: isAdmin },
  ];

  const visibleTabs = tabs.filter((t) => t.visible);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 border-b-2 border-[#BBA168] pb-3">
        <ShieldCheck className="w-7 h-7 text-[#9E824C]" />
        <h1 className="text-2xl font-extrabold text-[#0B2E25]">
          {isAdmin ? 'إدارة المستخدمين وسجل التدقيق الأمني' : 'إدارة حسابات الموظفين'}
        </h1>
      </div>

      {visibleTabs.length > 1 && (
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
      )}

      <div className="bg-[#F8F7F3] rounded-2xl p-5 min-h-[400px]">
        {activeTab === 'users' && <UsersScopesTab />}
        {activeTab === 'audit' && isAdmin && <AuditLogsTab />}
      </div>
    </div>
  );
}