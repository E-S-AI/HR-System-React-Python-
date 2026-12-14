import { History, ArrowLeft } from 'lucide-react';
import type { ChangeLogRead } from '../../types/employee';

interface ChangesTabProps {
  items: ChangeLogRead[];
}

export function ChangesTab({ items }: ChangesTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <History className="w-5 h-5 text-[#9E824C]" />
        <h3 className="text-sm font-extrabold text-[#0B2E25]">
          سجل التغييرات على البطاقة الذاتية ({items.length})
        </h3>
      </div>

      {items.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-[#FAF7F0]/60 border border-[#BBA168]/40 text-xs text-slate-500 font-semibold">
          لم تُسجّل أي تعديلات لاحقة على بطاقة هذا الموظف بعد.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#BBA168]/40 bg-white">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#0B2E25] text-[#CEB682]">
              <tr>
                <th className="px-4 py-3 font-bold">التاريخ والوقت</th>
                <th className="px-4 py-3 font-bold">الحقل المعدّل</th>
                <th className="px-4 py-3 font-bold">التغيير (من ← إلى)</th>
                <th className="px-4 py-3 font-bold">سبب التعديل</th>
                <th className="px-4 py-3 font-bold">المستخدم</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((log) => (
                <tr key={log.id} className="hover:bg-[#FAF7F0]/60">
                  <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap" dir="ltr">
                    {new Date(log.changed_at).toLocaleString('ar-SY', {
                      year: 'numeric',
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="px-4 py-3 font-bold text-[#0B2E25]">
                    {log.field_label_ar || log.field_name}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 line-through">
                        {log.old_value || 'فارغ'}
                      </span>
                      <ArrowLeft className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold">
                        {log.new_value || 'فارغ'}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {log.change_reason || '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500">
                    #{log.changed_by_user_id}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}