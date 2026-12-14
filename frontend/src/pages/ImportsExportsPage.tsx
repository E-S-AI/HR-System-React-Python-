import { useState } from 'react';
import { FileSpreadsheet, Upload, Download, History } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ImportTab } from '../components/importsExports/ImportTab';
import { ExportTab } from '../components/importsExports/ExportTab';
import { ExportLogsTab } from '../components/importsExports/ExportLogsTab';

type TabKey = 'import' | 'export' | 'logs';

export function ImportsExportsPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('CENTRAL_ADMIN');
  const [activeTab, setActiveTab] = useState<TabKey>('import');

  return (
    <div className="space-y-5">
      {/* الترويسة */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/50 p-5 shadow-xs flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-xl bg-[#0B2E25] text-[#CEB682] border border-[#BBA168] flex items-center justify-center shrink-0">
          <FileSpreadsheet className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-lg font-extrabold text-[#0B2E25]">
            الاستيراد والتصدير الجماعي (Excel / CSV)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            استيراد جداول الموظفين على مرحلتين (معاينة وفحص الأخطاء ثم اعتماد) وتصدير تقارير مفلترة بالأعمدة المطلوبة.
          </p>
        </div>
      </div>

      {/* شريط التبويبات */}
      <div className="bg-white rounded-2xl border border-[#BBA168]/40 shadow-xs overflow-hidden">
        <div className="flex overflow-x-auto border-b border-[#BBA168]/30 bg-[#FAF7F0]/70 px-3 pt-2 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs font-bold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              activeTab === 'import'
                ? 'border-[#0B2E25] text-[#0B2E25] bg-white rounded-t-xl'
                : 'border-transparent text-slate-600 hover:text-[#0B2E25]'
            }`}
          >
            <Upload className="w-4 h-4 text-[#9E824C]" />
            <span>استيراد بيانات الموظفين</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-xs font-bold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              activeTab === 'export'
                ? 'border-[#0B2E25] text-[#0B2E25] bg-white rounded-t-xl'
                : 'border-transparent text-slate-600 hover:text-[#0B2E25]'
            }`}
          >
            <Download className="w-4 h-4 text-[#9E824C]" />
            <span>تصدير جداول مفلترة</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('logs')}
              className={`inline-flex items-center gap-2 px-4 py-3 text-xs font-bold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                activeTab === 'logs'
                  ? 'border-[#0B2E25] text-[#0B2E25] bg-white rounded-t-xl'
                  : 'border-transparent text-slate-600 hover:text-[#0B2E25]'
              }`}
            >
              <History className="w-4 h-4 text-[#9E824C]" />
              <span>سجل عمليات التصدير</span>
            </button>
          )}
        </div>

        <div className="p-6">
          {activeTab === 'import' && <ImportTab />}
          {activeTab === 'export' && <ExportTab />}
          {activeTab === 'logs' && isAdmin && <ExportLogsTab />}
        </div>
      </div>
    </div>
  );
}