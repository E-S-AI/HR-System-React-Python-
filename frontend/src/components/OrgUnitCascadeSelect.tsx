import { useMemo } from 'react';
import type { OrgUnit } from '../types/org';

interface OrgUnitCascadeSelectProps {
  orgUnits: OrgUnit[];
  value: string; // '' أو رقم الوحدة التنظيمية كنص
  onChange: (orgUnitId: string) => void;
  disabled?: boolean;
}

const LEVEL_LABELS = [
  'المستوى التنظيمي الأول',
  'المستوى التنظيمي الثاني',
  'المستوى التنظيمي الثالث',
  'المستوى التنظيمي الرابع',
  'المستوى التنظيمي الخامس',
] as const;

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

  // تتبع المسار من الوحدة المختارة صعوداً حتى المستوى الأول (مع حماية ضد أي دورة)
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

  // تجهيز خيارات كل مستوى بناءً على الأب المختار في المستوى السابق
  const levelOptions = useMemo<OrgUnit[][]>(() => {
    const getChildren = (parentId: number | null) =>
      orgUnits.filter(
        (u) =>
          (parentId === null ? u.parent_id === null : u.parent_id === parentId) &&
          (u.is_active || selectedSet.has(u.id))
      );

    const lvl1 = getChildren(null);
    const lvl2 = selectedPath[0] !== null ? getChildren(selectedPath[0]) : [];
    const lvl3 = selectedPath[1] !== null ? getChildren(selectedPath[1]) : [];
    const lvl4 = selectedPath[2] !== null ? getChildren(selectedPath[2]) : [];
    const lvl5 = selectedPath[3] !== null ? getChildren(selectedPath[3]) : [];

    return [lvl1, lvl2, lvl3, lvl4, lvl5];
  }, [orgUnits, selectedPath, selectedSet]);

  // إظهار المستوى الخامس تلقائياً إذا كانت هناك وحدات في المستوى 5 تحت الاختيار أو في الهيكل
  const showLevel5 = useMemo(
    () =>
      selectedPath[4] !== null ||
      levelOptions[4].length > 0 ||
      orgUnits.some((u) => u.level_number >= 5),
    [selectedPath, levelOptions, orgUnits]
  );

  const visibleLevels = showLevel5 ? [0, 1, 2, 3, 4] : [0, 1, 2, 3];

  const handleLevelChange = (levelIdx: number, rawVal: string) => {
    if (rawVal) {
      // اختيار وحدة في هذا المستوى يصبح هو org_unit_id الجديد (وتُصفّر المستويات الأدنى تلقائياً)
      onChange(rawVal);
      return;
    }

    // عند تفريغ مستوى معيّن، نعود تلقائياً للمستوى الأعلى منه مباشرة (أو فارغ إذا كان المستوى الأول)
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
          placeholder = `— اختر ${LEVEL_LABELS[idx - 1]} أولاً —`;
        } else if (options.length === 0) {
          placeholder = '— لا توجد وحدات فرعية —';
        }

        return (
          <div key={idx}>
            <label className={labelClass}>{LEVEL_LABELS[idx]}</label>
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