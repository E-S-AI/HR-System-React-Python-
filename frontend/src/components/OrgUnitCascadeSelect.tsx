import { useMemo } from 'react';
import type { OrgUnit } from '../types/org';

interface OrgUnitCascadeSelectProps {
  orgUnits: OrgUnit[];
  value: string; // '' أو رقم الوحدة التنظيمية كنص
  onChange: (orgUnitId: string) => void;
  disabled?: boolean;
}

const LEVEL_LABELS: Record<number, string> = {
  1: 'المستوى التنظيمي الأول',
  2: 'المستوى التنظيمي الثاني',
  3: 'المستوى التنظيمي الثالث',
  4: 'المستوى التنظيمي الرابع',
  5: 'المستوى التنظيمي الخامس',
};

export function OrgUnitCascadeSelect({
  orgUnits,
  value,
  onChange,
  disabled = false,
}: OrgUnitCascadeSelectProps) {
  // فهرس سريع بالـ id
  const unitMap = useMemo(() => {
    const map = new Map<number, OrgUnit>();
    for (const u of orgUnits) map.set(u.id, u);
    return map;
  }, [orgUnits]);

  // تتبع المسار من الوحدة المختارة صعوداً حتى أعلى جذر متاح ضمن النطاق
  const selectedPath = useMemo<Array<number | null>>(() => {
    const empty: Array<number | null> = [null, null, null, null, null];
    const parsedId = Number(value);
    if (!value || Number.isNaN(parsedId) || !unitMap.has(parsedId)) {
      return empty;
    }

    const chain: number[] = [];
    const visited = new Set<number>();
    let cur: OrgUnit | undefined = unitMap.get(parsedId);

    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      chain.unshift(cur.id);
      cur = cur.parent_id ? unitMap.get(cur.parent_id) : undefined;
    }

    for (let i = 0; i < Math.min(chain.length, 5); i++) {
      empty[i] = chain[i];
    }
    return empty;
  }, [value, unitMap]);

  const selectedSet = useMemo(
    () => new Set(selectedPath.filter((id): id is number => id !== null)),
    [selectedPath]
  );

  // الجذور هي أي وحدة ليس لها أب داخل القائمة المتاحة (يعمل للمركزية من م1 وللفرعية من م2)
  const levelOptions = useMemo<OrgUnit[][]>(() => {
    const roots = orgUnits.filter(
      (u) =>
        (u.parent_id === null || !unitMap.has(u.parent_id)) &&
        (u.is_active || selectedSet.has(u.id))
    );

    const getChildren = (parentId: number) =>
      orgUnits.filter(
        (u) => u.parent_id === parentId && (u.is_active || selectedSet.has(u.id))
      );

    const lvl1 = roots;
    const lvl2 = selectedPath[0] !== null ? getChildren(selectedPath[0]) : [];
    const lvl3 = selectedPath[1] !== null ? getChildren(selectedPath[1]) : [];
    const lvl4 = selectedPath[2] !== null ? getChildren(selectedPath[2]) : [];
    const lvl5 = selectedPath[3] !== null ? getChildren(selectedPath[3]) : [];

    return [lvl1, lvl2, lvl3, lvl4, lvl5];
  }, [orgUnits, unitMap, selectedPath, selectedSet]);

  // رقم المستوى الفعلي للجذور (1 للمركزية، 2 للمديرية الفرعية)
  const baseLevel = useMemo(() => {
    const roots = levelOptions[0];
    if (roots.length === 0) return 1;
    return Math.min(...roots.map((u) => u.level_number || 1));
  }, [levelOptions]);

  const maxDepth = useMemo(() => {
    const maxLvl = orgUnits.reduce((m, u) => Math.max(m, u.level_number || 1), baseLevel);
    return Math.min(5, Math.max(4, maxLvl - baseLevel + 1));
  }, [orgUnits, baseLevel]);

  const visibleLevels = useMemo(
    () => Array.from({ length: maxDepth }, (_, i) => i),
    [maxDepth]
  );

  const labelForIdx = (idx: number) =>
    LEVEL_LABELS[baseLevel + idx] || `المستوى ${baseLevel + idx}`;

  const handleLevelChange = (levelIdx: number, rawVal: string) => {
    if (rawVal) {
      onChange(rawVal);
      return;
    }
    const parentId = levelIdx > 0 ? selectedPath[levelIdx - 1] : null;
    onChange(parentId !== null ? String(parentId) : '');
  };

  const selectClass =
    'w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/30 outline-none text-xs font-semibold bg-white disabled:bg-slate-100 disabled:text-slate-400';
  const labelClass = 'block text-[11px] font-bold text-[#0B2E25] mb-1';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-xl bg-[#FAF7F0]/70 border border-[#BBA168]/40">
      {visibleLevels.map((idx) => {
        const options = levelOptions[idx];
        const currentVal = selectedPath[idx] !== null ? String(selectedPath[idx]) : '';
        const parentMissing = idx > 0 && selectedPath[idx - 1] === null;
        const isDisabled = disabled || parentMissing || options.length === 0;

        let placeholder = '— غير محدد —';
        if (parentMissing) {
          placeholder = `— اختر ${labelForIdx(idx - 1)} أولاً —`;
        } else if (options.length === 0) {
          placeholder = '— لا توجد وحدات فرعية —';
        }

        return (
          <div key={idx}>
            <label className={labelClass}>{labelForIdx(idx)}</label>
            <select
              value={currentVal}
              disabled={isDisabled}
              onChange={(e) => handleLevelChange(idx, e.target.value)}
              className={selectClass}
            >
              <option value="">{placeholder}</option>
              {options.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name_ar} [{u.code}]{!u.is_active ? ' (موقوفة)' : ''}
                </option>
              ))}
            </select>
          </div>
        );
      })}
    </div>
  );
}