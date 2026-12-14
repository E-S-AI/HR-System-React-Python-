import { useEffect, useMemo, useState } from 'react';
import {
  getCachedOrgUnitJobTitles,
  type OrgUnitJobTitle,
} from '../services/orgJobTitles';

interface JobTitleCascadeInputProps {
  orgUnitId: string;
  value: string;
  onChange: (value: string) => void;
  label?: string;
  className?: string;
  labelClassName?: string;
  disabled?: boolean;
}

const CUSTOM_SENTINEL = '__CUSTOM__';

export function JobTitleCascadeInput({
  orgUnitId,
  value,
  onChange,
  label = 'المسمى الوظيفي',
  className = 'w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/30 outline-none text-xs font-semibold bg-white',
  labelClassName = 'block text-[11px] font-bold text-[#0B2E25] mb-1',
  disabled = false,
}: JobTitleCascadeInputProps) {
  const [allTitles, setAllTitles] = useState<OrgUnitJobTitle[]>([]);
  const [customMode, setCustomMode] = useState(false);

  useEffect(() => {
    let active = true;
    getCachedOrgUnitJobTitles()
      .then((data) => {
        if (active) setAllTitles(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const unitTitles = useMemo(() => {
    const uid = Number(orgUnitId);
    if (!orgUnitId || Number.isNaN(uid)) return [];
    return allTitles.filter(
      (t) => t.org_unit_id === uid && (t.is_active || t.title_ar === value)
    );
  }, [allTitles, orgUnitId, value]);

  // إذا كان للموظف مسمى غير موجود في قائمة الوحدة الحالية، نبقيه قابلاً للاختيار والتعديل
  const isLegacyOrCustomValue = Boolean(
    value && unitTitles.length > 0 && !unitTitles.some((t) => t.title_ar === value)
  );

  // العودة تلقائياً لوضع القائمة عند تغيير الوحدة إذا كان الحقل فارغاً
  useEffect(() => {
    if (!value) {
      setCustomMode(false);
    }
  }, [orgUnitId, value]);

  if (unitTitles.length === 0 || customMode) {
    return (
      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <label className={labelClassName.replace('mb-1', '')}>{label}</label>
          {unitTitles.length > 0 && customMode && (
            <button
              type="button"
              onClick={() => setCustomMode(false)}
              className="text-[10px] font-bold text-[#9E824C] hover:text-[#0B2E25] underline cursor-pointer"
            >
              العودة لقائمة الوحدة
            </button>
          )}
        </div>
        <input
          type="text"
          maxLength={200}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={
            orgUnitId
              ? 'اكتب المسمى الوظيفي...'
              : 'اختر الوحدة التنظيمية لعرض المسميات، أو اكتب يدوياً'
          }
          className={className}
        />
      </div>
    );
  }

  return (
    <div>
      <label className={labelClassName}>{label}</label>
      <select
        disabled={disabled}
        value={value}
        onChange={(e) => {
          const picked = e.target.value;
          if (picked === CUSTOM_SENTINEL) {
            setCustomMode(true);
            onChange('');
          } else {
            setCustomMode(false);
            onChange(picked);
          }
        }}
        className={className}
      >
        <option value="">— اختر المسمى الوظيفي ({unitTitles.length}) —</option>
        {isLegacyOrCustomValue && (
          <option value={value}>{value} (حالي / خارج الدليل)</option>
        )}
        {unitTitles.map((t) => (
          <option key={t.id} value={t.title_ar}>
            {t.title_ar}
            {!t.is_active ? ' (موقوف)' : ''}
          </option>
        ))}
        <option value={CUSTOM_SENTINEL}>+ إدخال مسمى وظيفي مخصص...</option>
      </select>
    </div>
  );
}