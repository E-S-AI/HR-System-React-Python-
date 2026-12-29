import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Network,
  Plus,
  Search,
  ChevronDown,
  ChevronLeft,
  Pencil,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  XCircle,
  FolderTree,
  Table2,
  RefreshCw,
  AlertCircle,
  X,
  Building2,
  MapPin,
  Briefcase,
  UserCheck,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../lib/api';
import {
  createOrgUnit,
  deleteOrgUnit,
  downloadOrgUnitsTemplate,
  fetchGovernorates,
  fetchOrgUnits,
  importOrgUnits,
  assignOrgUnitManager,
  updateOrgUnit,
} from '../services/lookups';
import { fetchEmployees } from '../services/employees';
import {
  createOrgUnitJobTitle,
  deleteOrgUnitJobTitle,
  fetchOrgUnitJobTitles,
  invalidateJobTitlesCache,
  updateOrgUnitJobTitle,
  type OrgUnitJobTitle,
} from '../services/orgJobTitles';
import type { Governorate, OrgImportResult, OrgTreeNode, OrgUnit, OrgUnitManagerResult } from '../types/org';
import type { EmployeeRead } from '../types/employee';

const LEVEL_NAMES: Record<number, string> = {
  1: 'المستوى 1 — الإدارة المركزية / الوزارة',
  2: 'المستوى 2 — المديرية العامة / الفرع',
  3: 'المستوى 3 — المديرية / الدائرة',
  4: 'المستوى 4 — الشعبة',
  5: 'المستوى 5 — القسم / الوحدة',
};

const LEVEL_BADGE_STYLES: Record<number, string> = {
  1: 'bg-[#0B2E25] text-[#CEB682] border-[#BBA168]',
  2: 'bg-[#114235] text-white border-[#175646]',
  3: 'bg-[#F4EFE2] text-[#0B2E25] border-[#BBA168]',
  4: 'bg-slate-100 text-slate-800 border-slate-300',
  5: 'bg-white text-slate-600 border-slate-200',
};

function buildOrgTree(units: OrgUnit[]): OrgTreeNode[] {
  const map = new Map<number, OrgTreeNode>();
  const roots: OrgTreeNode[] = [];

  for (const u of units) {
    map.set(u.id, { ...u, children: [] });
  }

  for (const node of map.values()) {
    if (node.parent_id && map.has(node.parent_id)) {
      map.get(node.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

function getSubtreeIds(rootId: number, allUnits: OrgUnit[]): Set<number> {
  const blocked = new Set<number>([rootId]);
  const queue = [rootId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const u of allUnits) {
      if (u.parent_id === cur && !blocked.has(u.id)) {
        blocked.add(u.id);
        queue.push(u.id);
      }
    }
  }
  return blocked;
}

export function OrgUnitsPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('CENTRAL_ADMIN');

  const [units, setUnits] = useState<OrgUnit[]>([]);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const [jobTitles, setJobTitles] = useState<OrgUnitJobTitle[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // فلاتر وعرض
  const [viewMode, setViewMode] = useState<'tree' | 'table' | 'jobs'>('tree');
  const [quickJobUnitId, setQuickJobUnitId] = useState<string>('');
  const [quickJobTitle, setQuickJobTitle] = useState('');
  const [quickJobLoc, setQuickJobLoc] = useState('');
  const [search, setSearch] = useState('');
  const [govFilter, setGovFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  // نافذة إضافة وحدة جديدة
  const [createOpen, setCreateOpen] = useState(false);
  const [createCode, setCreateCode] = useState('');
  const [createName, setCreateName] = useState('');
  const [createParentId, setCreateParentId] = useState<string>('');
  const [createGovCode, setCreateGovCode] = useState<string>('');
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // نافذة تعديل وحدة
  const [editUnit, setEditUnit] = useState<OrgUnit | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [editParentId, setEditParentId] = useState<string>('');
  const [editGovCode, setEditGovCode] = useState<string>('');
  const [editActive, setEditActive] = useState(true);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // نافذة المسميات الوظيفية للوحدة
  const [jobsModalUnit, setJobsModalUnit] = useState<OrgUnit | null>(null);
  const [newJobTitle, setNewJobTitle] = useState('');
  const [newJobLocation, setNewJobLocation] = useState('');
  const [jobSaving, setJobSaving] = useState(false);
  const [jobError, setJobError] = useState<string | null>(null);
  const [editingJobId, setEditingJobId] = useState<number | null>(null);
  const [editingJobTitle, setEditingJobTitle] = useState('');
  const [editingJobLoc, setEditingJobLoc] = useState('');

  // نافذة تعيين / تغيير مدير الوحدة (مع ربط OTP 2FA تلقائياً)
  const [mgrModalUnit, setMgrModalUnit] = useState<OrgUnit | null>(null);
  const [mgrSearch, setMgrSearch] = useState('');
  const [mgrCandidates, setMgrCandidates] = useState<EmployeeRead[]>([]);
  const [mgrLoadingEmps, setMgrLoadingEmps] = useState(false);
  const [mgrSelectedId, setMgrSelectedId] = useState<number | null>(null);
  const [mgrSaving, setMgrSaving] = useState(false);
  const [mgrError, setMgrError] = useState<string | null>(null);
  const [mgrBanner, setMgrBanner] = useState<OrgUnitManagerResult | null>(null);

  // استيراد Excel
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<OrgImportResult | null>(null);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [unitsData, govsData, jtData] = await Promise.all([
        fetchOrgUnits(),
        fetchGovernorates(),
        fetchOrgUnitJobTitles(true).catch(() => [] as OrgUnitJobTitle[]),
      ]);
      setUnits(unitsData);
      setGovernorates(govsData);
      setJobTitles(jtData);
      setExpandedIds((prev) => {
        if (prev.size > 0) return prev;
        const idSet = new Set(unitsData.map((u) => u.id));
        const initial = new Set<number>();
        for (const u of unitsData) {
          if (!u.parent_id || !idSet.has(u.parent_id)) {
            initial.add(u.id);
          }
        }
        return initial;
      });
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const reloadJobTitles = async () => {
    invalidateJobTitlesCache();
    const jtData = await fetchOrgUnitJobTitles(true).catch(() => [] as OrgUnitJobTitle[]);
    setJobTitles(jtData);
  };

  const govMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of governorates) m.set(g.code, g.name_ar);
    return m;
  }, [governorates]);

  const unitMap = useMemo(() => {
    const m = new Map<number, OrgUnit>();
    for (const u of units) m.set(u.id, u);
    return m;
  }, [units]);

  const jobsByUnit = useMemo(() => {
    const m = new Map<number, OrgUnitJobTitle[]>();
    for (const jt of jobTitles) {
      const arr = m.get(jt.org_unit_id) || [];
      arr.push(jt);
      m.set(jt.org_unit_id, arr);
    }
    return m;
  }, [jobTitles]);

  const modalJobs = useMemo(() => {
    if (!jobsModalUnit) return [];
    return jobsByUnit.get(jobsModalUnit.id) || [];
  }, [jobsModalUnit, jobsByUnit]);

  const filteredFlat = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units.filter((u) => {
      if (govFilter && u.governorate_code !== govFilter) return false;
      if (statusFilter === 'active' && !u.is_active) return false;
      if (statusFilter === 'inactive' && u.is_active) return false;
      if (q) {
        const matchName = u.name_ar.toLowerCase().includes(q);
        const matchCode = u.code.toLowerCase().includes(q);
        const unitJobs = jobsByUnit.get(u.id) || [];
        const matchJob = unitJobs.some(
          (jt) =>
            jt.title_ar.toLowerCase().includes(q) ||
            (jt.work_location || '').toLowerCase().includes(q)
        );
        if (!matchName && !matchCode && !matchJob) return false;
      }
      return true;
    });
  }, [units, search, govFilter, statusFilter, jobsByUnit]);

  const filteredJobTitles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobTitles.filter((jt) => {
      const unit = unitMap.get(jt.org_unit_id);
      if (govFilter && unit?.governorate_code !== govFilter) return false;
      if (statusFilter === 'active' && !jt.is_active) return false;
      if (statusFilter === 'inactive' && jt.is_active) return false;
      if (q) {
        const matchTitle = jt.title_ar.toLowerCase().includes(q);
        const matchLoc = (jt.work_location || '').toLowerCase().includes(q);
        const matchUnit = (unit?.name_ar || '').toLowerCase().includes(q);
        const matchCode = (unit?.code || '').toLowerCase().includes(q);
        if (!matchTitle && !matchLoc && !matchUnit && !matchCode) return false;
      }
      return true;
    });
  }, [jobTitles, unitMap, search, govFilter, statusFilter]);

  const treeRoots = useMemo(() => {
    const hasActiveFilter = Boolean(search.trim() || govFilter || statusFilter !== 'all');
    if (!hasActiveFilter) {
      return buildOrgTree(units);
    }
    const includedIds = new Set<number>();
    for (const u of filteredFlat) {
      let cur: OrgUnit | undefined = u;
      while (cur) {
        includedIds.add(cur.id);
        cur = cur.parent_id ? unitMap.get(cur.parent_id) : undefined;
      }
    }
    return buildOrgTree(units.filter((u) => includedIds.has(u.id)));
  }, [units, filteredFlat, unitMap, search, govFilter, statusFilter]);

  const matchedIds = useMemo(
    () => new Set(filteredFlat.map((u) => u.id)),
    [filteredFlat]
  );

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setExpandedIds(new Set(units.map((u) => u.id)));
  const collapseAll = () => setExpandedIds(new Set());

  const openCreateModal = (parent?: OrgUnit) => {
    setCreateError(null);
    setCreateCode('');
    setCreateName('');
    setCreateParentId(parent ? String(parent.id) : '');
    setCreateGovCode(parent?.governorate_code || '');
    setCreateOpen(true);
  };

  const handleParentSelectChange = (parentIdStr: string) => {
    setCreateParentId(parentIdStr);
    if (parentIdStr) {
      const parent = unitMap.get(Number(parentIdStr));
      if (parent?.governorate_code && !createGovCode) {
        setCreateGovCode(parent.governorate_code);
      }
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreateSubmitting(true);
    try {
      const created = await createOrgUnit({
        code: createCode.trim(),
        name_ar: createName.trim(),
        parent_id: createParentId ? Number(createParentId) : null,
        governorate_code: createGovCode || null,
      });
      setCreateOpen(false);
      await loadData();
      if (created.parent_id) {
        setExpandedIds((prev) => new Set(prev).add(created.parent_id!));
      }
    } catch (err) {
      setCreateError(extractErrorMessage(err).summary);
    } finally {
      setCreateSubmitting(false);
    }
  };

  const openEditModal = (unit: OrgUnit) => {
    setEditError(null);
    setEditUnit(unit);
    setEditCode(unit.code);
    setEditName(unit.name_ar);
    setEditParentId(unit.parent_id ? String(unit.parent_id) : '');
    setEditGovCode(unit.governorate_code || '');
    setEditActive(unit.is_active);
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editUnit) return;
    setEditError(null);
    setEditSubmitting(true);
    try {
      await updateOrgUnit(editUnit.id, {
        code: editCode.trim(),
        name_ar: editName.trim(),
        parent_id: editParentId ? Number(editParentId) : null,
        governorate_code: editGovCode || null,
        is_active: editActive,
      });
      setEditUnit(null);
      await loadData();
    } catch (err) {
      setEditError(extractErrorMessage(err).summary);
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDeleteUnit = async (unit: OrgUnit) => {
    const childrenCount = units.filter((c) => c.parent_id === unit.id).length;
    const msg =
      childrenCount > 0
        ? `الوحدة (${unit.name_ar}) تحتوي على ${childrenCount} وحدة فرعية. هل تريد فعلاً حذفها؟ قد يفشل الحذف في حال وجود تبعيات.`
        : `هل تريد حذف الوحدة (${unit.name_ar})؟ لا يمكن التراجع عن هذه العملية.`;
    if (!window.confirm(msg)) return;
    setErrorMsg(null);
    setDeleting(true);
    try {
      await deleteOrgUnit(unit.id);
      await loadData();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadTemplate = async () => {
    setErrorMsg(null);
    try {
      await downloadOrgUnitsTemplate();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    }
  };

  const handleImportFilePicked = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setImportResult(null);
    setImporting(true);
    try {
      const result = await importOrgUnits(file);
      setImportResult(result);
      await loadData();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setImporting(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handleQuickToggleStatus = async (unit: OrgUnit) => {
    try {
      await updateOrgUnit(unit.id, { is_active: !unit.is_active });
      await loadData();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    }
  };

  const openJobsModal = (unit: OrgUnit) => {
    setJobsModalUnit(unit);
    setNewJobTitle('');
    setNewJobLocation('');
    setJobError(null);
    setEditingJobId(null);
  };

  const handleAddJobTitle = async (e: FormEvent) => {
    e.preventDefault();
    if (!jobsModalUnit || !newJobTitle.trim()) return;
    setJobError(null);
    setJobSaving(true);
    try {
      await createOrgUnitJobTitle(jobsModalUnit.id, {
        title_ar: newJobTitle.trim(),
        work_location: newJobLocation.trim() || null,
      });
      setNewJobTitle('');
      setNewJobLocation('');
      await reloadJobTitles();
    } catch (err) {
      setJobError(extractErrorMessage(err).summary);
    } finally {
      setJobSaving(false);
    }
  };

  const handleQuickAddJobTitle = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !quickJobUnitId || !quickJobTitle.trim()) return;
    setJobError(null);
    setJobSaving(true);
    try {
      await createOrgUnitJobTitle(Number(quickJobUnitId), {
        title_ar: quickJobTitle.trim(),
        work_location: quickJobLoc.trim() || null,
      });
      setQuickJobTitle('');
      setQuickJobLoc('');
      await reloadJobTitles();
    } catch (err) {
      setJobError(extractErrorMessage(err).summary);
    } finally {
      setJobSaving(false);
    }
  };

  const handleSaveJobEdit = async (jobId: number) => {
    if (!editingJobTitle.trim()) return;
    setJobError(null);
    setJobSaving(true);
    try {
      await updateOrgUnitJobTitle(jobId, {
        title_ar: editingJobTitle.trim(),
        work_location: editingJobLoc.trim() || '',
      });
      setEditingJobId(null);
      await reloadJobTitles();
    } catch (err) {
      setJobError(extractErrorMessage(err).summary);
    } finally {
      setJobSaving(false);
    }
  };

  const handleToggleJobActive = async (jt: OrgUnitJobTitle) => {
    setJobError(null);
    try {
      await updateOrgUnitJobTitle(jt.id, { is_active: !jt.is_active });
      await reloadJobTitles();
    } catch (err) {
      setJobError(extractErrorMessage(err).summary);
    }
  };

  const handleDeleteJob = async (jt: OrgUnitJobTitle) => {
    if (!window.confirm(`حذف المسمى الوظيفي "${jt.title_ar}"؟`)) return;
    setJobError(null);
    try {
      await deleteOrgUnitJobTitle(jt.id);
      await reloadJobTitles();
    } catch (err) {
      setJobError(extractErrorMessage(err).summary);
    }
  };

  const validParentUnits = useMemo(
    () => units.filter((u) => u.level_number < 5 && u.is_active),
    [units]
  );

  const validEditParents = useMemo(() => {
    if (!editUnit) return [];
    const blocked = getSubtreeIds(editUnit.id, units);
    return units.filter((u) => u.level_number < 5 && !blocked.has(u.id));
  }, [editUnit, units]);

  const activeCount = useMemo(() => units.filter((u) => u.is_active).length, [units]);
  const hasFilter = Boolean(search.trim() || govFilter || statusFilter !== 'all');

  useEffect(() => {
    if (!mgrModalUnit) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setMgrLoadingEmps(true);
      try {
        const list = await fetchEmployees({
          search: mgrSearch.trim() || undefined,
          limit: 40,
          sort_by: 'name',
        });
        if (!cancelled) setMgrCandidates(list);
      } catch {
        if (!cancelled) setMgrCandidates([]);
      } finally {
        if (!cancelled) setMgrLoadingEmps(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mgrModalUnit, mgrSearch]);

  const openManagerModal = (unit: OrgUnit) => {
    setMgrModalUnit(unit);
    setMgrSelectedId(unit.manager_employee_id ?? null);
    setMgrSearch('');
    setMgrError(null);
  };

  const handleSaveManager = async (targetEmpId: number | null) => {
    if (!mgrModalUnit) return;
    setMgrSaving(true);
    setMgrError(null);
    try {
      const res = await assignOrgUnitManager(mgrModalUnit.id, targetEmpId);
      setMgrBanner(res);
      setMgrModalUnit(null);
      await loadData();
    } catch (err) {
      setMgrError(extractErrorMessage(err).summary);
    } finally {
      setMgrSaving(false);
    }
  };

  const renderTreeNode = (node: OrgTreeNode, depth = 0) => {
    const hasChildren = node.children.length > 0;
    const isExpanded = hasFilter || expandedIds.has(node.id);
    const isDirectMatch = !hasFilter || matchedIds.has(node.id);
    const unitActiveJobs = (jobsByUnit.get(node.id) || []).filter((j) => j.is_active);
    const unitJobsCount = unitActiveJobs.length;

    return (
      <div key={node.id} className="select-none">
        <div
          style={{ marginRight: `${depth * 22}px` }}
          className={`group flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border mb-1.5 transition-all ${
            !node.is_active
              ? 'bg-slate-50/80 border-slate-200 opacity-70'
              : isDirectMatch
                ? 'bg-white border-[#BBA168]/40 hover:border-[#0B2E25] shadow-2xs'
                : 'bg-[#FAF7F0]/60 border-slate-200/70'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => hasChildren && toggleExpand(node.id)}
              disabled={!hasChildren}
              className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                hasChildren
                  ? 'bg-[#F4EFE2] text-[#0B2E25] hover:bg-[#BBA168] cursor-pointer'
                  : 'text-slate-300 cursor-default'
              }`}
            >
              {hasChildren ? (
                isExpanded ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronLeft className="w-4 h-4" />
                )
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-[#BBA168]" />
              )}
            </button>

            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${
                LEVEL_BADGE_STYLES[node.level_number] || LEVEL_BADGE_STYLES[5]
              }`}
            >
              م{node.level_number}
            </span>

            <span
              dir="ltr"
              className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-[#0B2E25] border border-slate-200 shrink-0"
            >
              {node.code}
            </span>

            <span className="font-bold text-sm text-[#0B2E25] truncate">
              {node.name_ar}
            </span>

            {node.governorate_code && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FAF7F0] text-[#9E824C] border border-[#BBA168]/40 shrink-0">
                <MapPin className="w-3 h-3" />
                {govMap.get(node.governorate_code) || node.governorate_code}
              </span>
            )}

            {node.manager_employee_name && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                <UserCheck className="w-3 h-3" />
                <span>المدير: {node.manager_employee_name}</span>
              </span>
            )}

            {hasChildren && (
              <span className="text-[11px] text-slate-400 font-semibold shrink-0">
                ({node.children.length})
              </span>
            )}

            {!node.is_active && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 shrink-0">
                غير فعّال
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 opacity-95 sm:opacity-80 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={() => openJobsModal(node)}
              title="المسميات الوظيفية للوحدة"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#F4EFE2] hover:bg-[#BBA168]/40 text-[#0B2E25] border border-[#BBA168]/50 transition-colors cursor-pointer"
            >
              <Briefcase className="w-3.5 h-3.5 text-[#9E824C]" />
              <span>المسميات ({unitJobsCount})</span>
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => openManagerModal(node)}
                  title="تعيين أو تغيير مدير الوحدة"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 hover:bg-emerald-700 text-emerald-800 hover:text-white border border-emerald-300 transition-colors cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">
                    {node.manager_employee_id ? 'تغيير المدير' : 'تعيين مدير'}
                  </span>
                </button>
                {node.level_number < 5 && node.is_active && (
                  <button
                    type="button"
                    onClick={() => openCreateModal(node)}
                    title="إضافة وحدة فرعية تابعة"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#FAF7F0] hover:bg-[#0B2E25] text-[#0B2E25] hover:text-[#CEB682] border border-[#BBA168]/60 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">فرعية</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openEditModal(node)}
                  title="تعديل الوحدة"
                  className="p-1.5 rounded-lg text-slate-600 hover:text-[#0B2E25] hover:bg-[#F4EFE2] transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteUnit(node)}
                  disabled={deleting}
                  title="حذف الوحدة"
                  className="p-1.5 rounded-lg text-red-600 hover:text-red-800 hover:bg-red-50 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          {unitActiveJobs.length > 0 && (
            <div className="w-full pt-2 mt-1 border-t border-[#BBA168]/20 flex flex-wrap items-center gap-1.5 pr-8">
              <span className="text-[10px] font-bold text-[#9E824C] ml-1">مسميات العمل:</span>
              {unitActiveJobs.map((jt) => (
                <button
                  key={jt.id}
                  type="button"
                  onClick={() => openJobsModal(node)}
                  title={isAdmin ? 'اضغط لتعديل أو إدارة مسميات الوحدة' : 'عرض مسميات الوحدة'}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/45 transition-colors cursor-pointer"
                >
                  <Briefcase className="w-2.5 h-2.5 text-[#9E824C] shrink-0" />
                  <span>{jt.title_ar}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {hasChildren && isExpanded && (
          <div className="border-r-2 border-[#BBA168]/30 mr-3 pr-1">
            {node.children.map((child) => renderTreeNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* الترويسة */}
      <div className="bg-white rounded-2xl border-2 border-[#BBA168]/50 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-[#0B2E25] text-[#CEB682] border border-[#BBA168] flex items-center justify-center shrink-0">
            <Network className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-[#0B2E25]">
              الهيكل التنظيمي الإداري والمسميات الوظيفية
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              إدارة شجرة الوحدات الإدارية (5 مستويات تنظيمية) والمسميات الوظيفية المرتبطة بكل وحدة.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/60 text-xs font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/60 text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تنزيل قالب Excel</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                disabled={importing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/60 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{importing ? 'جاري الاستيراد...' : 'استيراد Excel'}</span>
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(e) => handleImportFilePicked(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة وحدة تنظيمية</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* بانر نتيجة استيراد Excel */}
      {importResult && (
        <div
          className={`p-4 rounded-2xl border-2 text-xs space-y-2 ${
            importResult.errors && importResult.errors.length > 0
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-300 text-emerald-950'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>
                اكتمل استيراد الهيكل التنظيمي — تم إنشاء{' '}
                <strong className="font-mono">{importResult.created}</strong> وحدة، وتحديث{' '}
                <strong className="font-mono">{importResult.updated}</strong> وحدة
                {importResult.errors?.length
                  ? `، مع ${importResult.errors.length} ملاحظة/خطأ.`
                  : ' بنجاح.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setImportResult(null)}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {importResult.errors && importResult.errors.length > 0 && (
            <ul className="list-disc list-inside pr-5 space-y-0.5 text-[11px] text-red-800 max-h-40 overflow-y-auto">
              {importResult.errors.map((errItem, idx) => (
                <li key={idx}>
                  {typeof errItem === 'string'
                    ? errItem
                    : `${errItem.row ? `الصف ${errItem.row}: ` : ''}${errItem.message}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* إحصائيات سريعة */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl p-4 border border-[#BBA168]/40">
          <p className="text-[11px] font-bold text-slate-500">إجمالي الوحدات</p>
          <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">{units.length}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-[#BBA168]/40">
          <p className="text-[11px] font-bold text-slate-500">الوحدات الفعّالة</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{activeCount}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-[#BBA168]/40">
          <p className="text-[11px] font-bold text-slate-500">المسميات الوظيفية الفعّالة</p>
          <p className="text-2xl font-extrabold text-[#0B2E25] mt-1">
            {jobTitles.filter((j) => j.is_active).length}
          </p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-[#BBA168]/40">
          <p className="text-[11px] font-bold text-slate-500">المحافظات المعتمدة</p>
          <p className="text-2xl font-extrabold text-[#9E824C] mt-1">
            {governorates.length}
          </p>
        </div>
      </div>

      {/* شريط البحث والفلاتر وتبديل العرض */}
      <div className="bg-white rounded-2xl border border-[#BBA168]/40 p-4 shadow-xs flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#9E824C] absolute right-3 top-2.5" />
            <input
              type="text"
              placeholder="بحث باسم الوحدة أو الرمز أو مسمى العمل..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/30 outline-none text-xs font-semibold"
            />
          </div>

          <select
            value={govFilter}
            onChange={(e) => setGovFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] outline-none text-xs font-bold bg-white"
          >
            <option value="">جميع المحافظات</option>
            {governorates.map((g) => (
              <option key={g.code} value={g.code}>
                {g.name_ar} ({g.code})
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
            }
            className="px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] outline-none text-xs font-bold bg-white"
          >
            <option value="all">كل الحالات</option>
            <option value="active">الفعّالة فقط</option>
            <option value="inactive">غير الفعّالة فقط</option>
          </select>
        </div>

        <div className="flex items-center gap-2 justify-end">
          {viewMode === 'tree' && (
            <>
              <button
                type="button"
                onClick={expandAll}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/40 cursor-pointer"
              >
                توسيع الكل
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/40 cursor-pointer"
              >
                طي الكل
              </button>
            </>
          )}

          <div className="inline-flex rounded-xl bg-[#F4EFE2] p-0.5 border border-[#BBA168]/40">
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                viewMode === 'tree'
                  ? 'bg-[#0B2E25] text-[#CEB682]'
                  : 'text-[#0B2E25]/70'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
              <span>شجري</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-[#0B2E25] text-[#CEB682]'
                  : 'text-[#0B2E25]/70'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>جدول</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('jobs')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                viewMode === 'jobs'
                  ? 'bg-[#0B2E25] text-[#CEB682]'
                  : 'text-[#0B2E25]/70'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              <span>مسميات العمل ({jobTitles.length})</span>
            </button>
          </div>
        </div>
      </div>

            {mgrBanner && (
        <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-400 text-emerald-950 text-xs space-y-2 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm">
              <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                تم تحديث مدير الوحدة ({mgrBanner.unit.name_ar}):{' '}
                {mgrBanner.unit.manager_employee_name || 'بدون مدير (تم الإزالة)'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMgrBanner(null)}
              className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {mgrBanner.needs_2fa_enrollment && (
            <p className="text-emerald-900 font-semibold">
              • تم منح المدير صلاحية الموافقة وتفعيل إلزامية Google Authenticator (OTP 2FA) — يدخل لأول مرة من بوابة الإدارة والمدراء (/admin/login) لربط التطبيق.
            </p>
          )}
          {mgrBanner.warning && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-semibold flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{mgrBanner.warning}</span>
            </div>
          )}
          {mgrBanner.reverted_to_employee_pin && (
            <div className="p-3 rounded-xl bg-amber-100 border-2 border-amber-400 text-amber-950 space-y-1">
              <div className="font-extrabold">
                تنبيه مهم للمدير السابق (عاد إلى حساب موظف عادي):
              </div>
              <div>
                رقم الهاتف:{' '}
                <strong className="font-mono" dir="ltr">
                  {mgrBanner.reverted_user_phone}
                </strong>{' '}
                — الرمز السري الجديد (PIN):{' '}
                <strong className="font-mono text-base px-2 py-0.5 rounded bg-white border border-amber-400" dir="ltr">
                  {mgrBanner.reverted_to_employee_pin}
                </strong>
              </div>
              <div className="text-[11px]">
                احفظ هذا الرمز وسلّمه للموظف للدخول من بوابة الموظفين (/login) — لن يظهر مرة أخرى.
              </div>
            </div>
          )}
          {mgrBanner.escalated_requests > 0 && (
            <p className="text-[11px] font-bold text-slate-700">
              • تم تصعيد {mgrBanner.escalated_requests} طلب إجازة معلّق تلقائياً إلى الموارد البشرية.
            </p>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* المحتوى: شجرة أو جدول */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-[#BBA168]/40 p-12 text-center space-y-2">
          <div className="w-8 h-8 border-4 border-[#BBA168] border-t-[#0B2E25] rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-500">جاري تحميل الهيكل التنظيمي...</p>
        </div>
      ) : viewMode === 'jobs' ? (
        <div className="space-y-4">
          {jobError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{jobError}</span>
            </div>
          )}

          {/* نموذج إضافة مسمى عمل جديد — للأدمن فقط */}
          {isAdmin && (
            <form
              onSubmit={handleQuickAddJobTitle}
              className="bg-white rounded-2xl border-2 border-[#BBA168]/50 p-4 shadow-xs space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B2E25]">
                <Briefcase className="w-4 h-4 text-[#9E824C]" />
                <span>إضافة مسمى عمل جديد لوحدة تنظيمية (صلاحية الأدمن فقط)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <select
                  required
                  value={quickJobUnitId}
                  onChange={(e) => setQuickJobUnitId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#0B2E25] text-xs font-semibold"
                >
                  <option value="">— اختر الوحدة التنظيمية * —</option>
                  {units
                    .filter((u) => u.is_active)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {'— '.repeat(Math.max(0, u.level_number - 1))}[{u.code}] {u.name_ar}
                      </option>
                    ))}
                </select>
                <input
                  type="text"
                  required
                  maxLength={200}
                  placeholder="مسمى العمل *"
                  value={quickJobTitle}
                  onChange={(e) => setQuickJobTitle(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#0B2E25] text-xs font-semibold"
                />
                <input
                  type="text"
                  maxLength={200}
                  placeholder="مكان العمل (اختياري)"
                  value={quickJobLoc}
                  onChange={(e) => setQuickJobLoc(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#0B2E25] text-xs font-semibold"
                />
                <button
                  type="submit"
                  disabled={jobSaving}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{jobSaving ? 'جاري الإضافة...' : 'إضافة مسمى العمل'}</span>
                </button>
              </div>
            </form>
          )}

          {/* جدول جميع مسميات العمل (تعديل للأدمن فقط — عرض فقط لـ HR المركزية والفرعية) */}
          <div className="bg-white rounded-2xl border border-[#BBA168]/40 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-[#0B2E25] text-[#CEB682]">
                  <tr>
                    <th className="px-4 py-3 font-bold">مسمى العمل</th>
                    <th className="px-4 py-3 font-bold">الوحدة التنظيمية</th>
                    <th className="px-4 py-3 font-bold">مكان العمل</th>
                    <th className="px-4 py-3 font-bold">المحافظة</th>
                    <th className="px-4 py-3 font-bold">الحالة</th>
                    {isAdmin && <th className="px-4 py-3 font-bold text-center">إجراءات</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredJobTitles.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isAdmin ? 6 : 5}
                        className="px-4 py-10 text-center text-slate-400 font-semibold"
                      >
                        لا توجد مسميات عمل مطابقة.
                      </td>
                    </tr>
                  ) : (
                    filteredJobTitles.map((jt) => {
                      const unit = unitMap.get(jt.org_unit_id);
                      const isEditing = editingJobId === jt.id;
                      return (
                        <tr key={jt.id} className="hover:bg-[#FAF7F0]/70">
                          <td className="px-4 py-3 font-bold text-[#0B2E25]">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingJobTitle}
                                onChange={(e) => setEditingJobTitle(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                              />
                            ) : (
                              jt.title_ar
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {unit ? (
                              <span>
                                <span className="font-mono text-[11px] text-[#9E824C] ml-1" dir="ltr">
                                  [{unit.code}]
                                </span>
                                {unit.name_ar}
                              </span>
                            ) : (
                              `#${jt.org_unit_id}`
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingJobLoc}
                                onChange={(e) => setEditingJobLoc(e.target.value)}
                                placeholder="مكان العمل"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                              />
                            ) : (
                              jt.work_location || '—'
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {unit?.governorate_code
                              ? govMap.get(unit.governorate_code) || unit.governorate_code
                              : 'مركزي'}
                          </td>
                          <td className="px-4 py-3">
                            {jt.is_active ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                                <CheckCircle2 className="w-3.5 h-3.5" /> فعّال
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-red-600 font-bold">
                                <XCircle className="w-3.5 h-3.5" /> موقوف
                              </span>
                            )}
                          </td>
                          {isAdmin && (
                            <td className="px-4 py-3 text-center whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={jobSaving}
                                    onClick={() => handleSaveJobEdit(jt.id)}
                                    className="px-2.5 py-1 rounded-lg bg-[#0B2E25] text-[#CEB682] font-bold cursor-pointer"
                                  >
                                    حفظ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingJobId(null)}
                                    className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold cursor-pointer"
                                  >
                                    إلغاء
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingJobId(jt.id);
                                      setEditingJobTitle(jt.title_ar);
                                      setEditingJobLoc(jt.work_location || '');
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/50 font-bold cursor-pointer"
                                  >
                                    تعديل
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleJobActive(jt)}
                                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                                  >
                                    {jt.is_active ? 'تعطيل' : 'تفعيل'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteJob(jt)}
                                    title="حذف المسمى"
                                    className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : filteredFlat.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#BBA168]/40 p-12 text-center space-y-2">
          <Building2 className="w-10 h-10 text-[#BBA168] mx-auto" />
          <p className="text-sm font-bold text-[#0B2E25]">لا توجد وحدات تنظيمية مطابقة</p>
          <p className="text-xs text-slate-500">
            {units.length === 0
              ? 'لم يتم إدخال وحدات تنظيمية بعد، ابدأ بإضافة الوحدة المركزية الأولى.'
              : 'جرّب تغيير كلمات البحث أو الفلاتر.'}
          </p>
        </div>
      ) : viewMode === 'tree' ? (
        <div className="bg-[#FAF7F0]/50 rounded-2xl border border-[#BBA168]/40 p-4">
          {treeRoots.map((root) => renderTreeNode(root, 0))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#BBA168]/40 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-[#0B2E25] text-[#CEB682]">
                <tr>
                  <th className="px-4 py-3 font-bold">الرمز</th>
                  <th className="px-4 py-3 font-bold">اسم الوحدة الإدارية</th>
                  <th className="px-4 py-3 font-bold">المستوى</th>
                  <th className="px-4 py-3 font-bold">الوحدة الأم</th>
                  <th className="px-4 py-3 font-bold">المحافظة</th>
                  <th className="px-4 py-3 font-bold">المدير المباشر</th>
                  <th className="px-4 py-3 font-bold">المسميات</th>
                  <th className="px-4 py-3 font-bold">الحالة</th>
                  {isAdmin && <th className="px-4 py-3 font-bold text-center">إجراءات</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFlat.map((u) => {
                  const parent = u.parent_id ? unitMap.get(u.parent_id) : null;
                  const jtCount = (jobsByUnit.get(u.id) || []).filter((j) => j.is_active).length;
                  return (
                    <tr key={u.id} className="hover:bg-[#FAF7F0]/70">
                      <td className="px-4 py-3 font-mono font-bold text-[#0B2E25]" dir="ltr">
                        {u.code}
                      </td>
                      <td className="px-4 py-3 font-bold text-[#0B2E25]">{u.name_ar}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                            LEVEL_BADGE_STYLES[u.level_number] || LEVEL_BADGE_STYLES[5]
                          }`}
                        >
                          المستوى {u.level_number}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {parent ? parent.name_ar : '— (جذر رئيسي)'}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {u.governorate_code
                          ? govMap.get(u.governorate_code) || u.governorate_code
                          : 'مركزي'}
                      </td>
                      <td className="px-4 py-3">
                        {u.manager_employee_name ? (
                          <span className="inline-flex items-center gap-1 text-emerald-800 font-bold">
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>{u.manager_employee_name}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openJobsModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4EFE2] hover:bg-[#BBA168]/40 text-[#0B2E25] font-bold cursor-pointer"
                        >
                          <Briefcase className="w-3 h-3 text-[#9E824C]" />
                          <span>{jtCount}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        {u.is_active ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> فعّال
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-600 font-bold">
                            <XCircle className="w-3.5 h-3.5" /> موقوف
                          </span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openManagerModal(u)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold cursor-pointer"
                            >
                              المدير
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="px-2.5 py-1 rounded-lg bg-[#FAF7F0] hover:bg-[#F4EFE2] text-[#0B2E25] border border-[#BBA168]/50 font-bold cursor-pointer"
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickToggleStatus(u)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                            >
                              {u.is_active ? 'تعطيل' : 'تفعيل'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUnit(u)}
                              disabled={deleting}
                              title="حذف الوحدة"
                              className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* نافذة إدارة المسميات الوظيفية للوحدة */}
      {jobsModalUnit && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4" />
                <div>
                  <h3 className="font-bold text-sm">المسميات الوظيفية للوحدة</h3>
                  <p className="text-[11px] text-[#CEB682]/80">
                    [{jobsModalUnit.code}] {jobsModalUnit.name_ar}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setJobsModalUnit(null)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {jobError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {jobError}
                </div>
              )}

              {isAdmin && (
                <form
                  onSubmit={handleAddJobTitle}
                  className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40 space-y-2.5"
                >
                  <p className="text-xs font-extrabold text-[#0B2E25]">
                    إضافة مسمى وظيفي جديد لهذه الوحدة
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      maxLength={200}
                      placeholder="المسمى الوظيفي *"
                      value={newJobTitle}
                      onChange={(e) => setNewJobTitle(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#0B2E25] text-xs font-semibold"
                    />
                    <input
                      type="text"
                      maxLength={200}
                      placeholder="مكان العمل (اختياري)"
                      value={newJobLocation}
                      onChange={(e) => setNewJobLocation(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#0B2E25] text-xs font-semibold"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={jobSaving}
                      className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{jobSaving ? 'جاري الإضافة...' : 'إضافة مسمى'}</span>
                    </button>
                  </div>
                </form>
              )}

              {modalJobs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                  لا توجد مسميات وظيفية مقيّدة لهذه الوحدة حتى الآن.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-[#BBA168]/30 rounded-xl overflow-hidden">
                  {modalJobs.map((jt) => (
                    <div
                      key={jt.id}
                      className={`p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                        jt.is_active ? 'bg-white' : 'bg-slate-50 opacity-75'
                      }`}
                    >
                      {editingJobId === jt.id ? (
                        <div className="flex-1 flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={editingJobTitle}
                            onChange={(e) => setEditingJobTitle(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                          />
                          <input
                            type="text"
                            value={editingJobLoc}
                            onChange={(e) => setEditingJobLoc(e.target.value)}
                            placeholder="مكان العمل"
                            className="sm:w-44 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                          />
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => handleSaveJobEdit(jt.id)}
                              disabled={jobSaving}
                              className="px-2.5 py-1 rounded-lg bg-[#0B2E25] text-[#CEB682] font-bold cursor-pointer"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingJobId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-[#0B2E25]">{jt.title_ar}</p>
                            {jt.work_location && (
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {jt.work_location}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                jt.is_active
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {jt.is_active ? 'فعّال' : 'موقوف'}
                            </span>
                            {isAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingJobId(jt.id);
                                    setEditingJobTitle(jt.title_ar);
                                    setEditingJobLoc(jt.work_location || '');
                                  }}
                                  className="p-1.5 rounded-lg text-slate-600 hover:bg-[#F4EFE2] cursor-pointer"
                                  title="تعديل"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleJobActive(jt)}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                                >
                                  {jt.is_active ? 'تعطيل' : 'تفعيل'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteJob(jt)}
                                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* نافذة إضافة وحدة تنظيمية جديدة */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-sm">إضافة وحدة تنظيمية جديدة</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-5 space-y-4">
              {createError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {createError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  الوحدة الأم (اتركه فارغاً لإنشاء وحدة مستوى 1)
                </label>
                <select
                  value={createParentId}
                  onChange={(e) => handleParentSelectChange(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                >
                  <option value="">— وحدة رئيسية (المستوى 1) —</option>
                  {validParentUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {'— '.repeat(u.level_number - 1)}[{u.code}] {u.name_ar} (م{u.level_number})
                    </option>
                  ))}
                </select>
                {createParentId && unitMap.get(Number(createParentId)) && (
                  <p className="text-[11px] text-[#9E824C] font-semibold mt-1">
                    ستُنشأ هذه الوحدة في:{' '}
                    {LEVEL_NAMES[unitMap.get(Number(createParentId))!.level_number + 1]}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    رمز الوحدة (Code) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    dir="ltr"
                    placeholder="مثال: MOAD-HR-01"
                    value={createCode}
                    onChange={(e) => setCreateCode(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    المحافظة (اختياري للمركزي)
                  </label>
                  <select
                    value={createGovCode}
                    onChange={(e) => setCreateGovCode(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                  >
                    <option value="">— مركزي / غير محدد —</option>
                    {governorates.map((g) => (
                      <option key={g.code} value={g.code}>
                        {g.name_ar} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  اسم الوحدة الإدارية بالعربية *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  placeholder="مثال: مديرية التنمية الإدارية في دمشق"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {createSubmitting ? 'جاري الحفظ...' : 'حفظ الوحدة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة تعديل وحدة قائمة */}
      {editUnit && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-sm">
                تعديل الوحدة ({editUnit.code})
              </h3>
              <button
                type="button"
                onClick={() => setEditUnit(null)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-5 space-y-4">
              {editError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {editError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  الوحدة الأم (اتركه فارغاً لجعلها وحدة مستوى 1)
                </label>
                <select
                  value={editParentId}
                  onChange={(e) => setEditParentId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                >
                  <option value="">— وحدة رئيسية (المستوى 1) —</option>
                  {validEditParents.map((u) => (
                    <option key={u.id} value={u.id}>
                      {'— '.repeat(u.level_number - 1)}[{u.code}] {u.name_ar} (م{u.level_number})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    رمز الوحدة (Code) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    dir="ltr"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                    المحافظة (اختياري للمركزي)
                  </label>
                  <select
                    value={editGovCode}
                    onChange={(e) => setEditGovCode(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold bg-white"
                  >
                    <option value="">— مركزي / غير محدد —</option>
                    {governorates.map((g) => (
                      <option key={g.code} value={g.code}>
                        {g.name_ar} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1">
                  اسم الوحدة بالعربية *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs font-semibold"
                />
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="w-4 h-4 accent-[#0B2E25]"
                />
                <span className="text-xs font-bold text-[#0B2E25]">
                  الوحدة فعّالة ونشطة في الهيكل التنظيمي
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditUnit(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {editSubmitting ? 'جاري التحديث...' : 'حفظ التعديلات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة تعيين / تغيير مدير الوحدة التنظيمية */}
      {mgrModalUnit && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-[#BBA168] w-full max-w-lg shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#0B2E25] text-[#CEB682] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4" />
                <h3 className="font-bold text-sm">
                  تعيين مدير الوحدة — {mgrModalUnit.name_ar}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMgrModalUnit(null)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/40 text-xs space-y-1">
                <div>
                  <span className="text-slate-500">المدير الحالي: </span>
                  <strong className="text-[#0B2E25]">
                    {mgrModalUnit.manager_employee_name || 'غير معيّن'}
                  </strong>
                </div>
                <p className="text-[11px] text-slate-600">
                  عند تعيين مدير، تُمنح له تلقائياً صلاحية قبول/رفض طلبات موظفي الوحدة ويصبح تسجيل دخوله عبر Google Authenticator (OTP 2FA).
                </p>
              </div>

              {mgrError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {mgrError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                  ابحث عن الموظف بالاسم أو الكود أو الهاتف
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-[#9E824C] absolute right-3 top-2.5" />
                  <input
                    type="text"
                    value={mgrSearch}
                    onChange={(e) => setMgrSearch(e.target.value)}
                    placeholder="اكتب اسم الموظف أو رقمه..."
                    className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-xs"
                  />
                </div>
              </div>

              <div className="border border-[#BBA168]/40 rounded-xl max-h-60 overflow-y-auto divide-y divide-slate-100">
                {mgrLoadingEmps ? (
                  <div className="p-6 text-center text-xs text-slate-500">جاري البحث...</div>
                ) : mgrCandidates.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    لا توجد نتائج مطابقة.
                  </div>
                ) : (
                  mgrCandidates.map((emp) => {
                    const selected = mgrSelectedId === emp.id;
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => setMgrSelectedId(emp.id)}
                        className={`w-full text-right px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#0B2E25] text-[#CEB682]'
                            : 'hover:bg-[#FAF7F0] text-[#0B2E25]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate">{emp.full_name_spaced}</div>
                          <div
                            className={`text-[11px] truncate ${
                              selected ? 'text-slate-200' : 'text-slate-500'
                            }`}
                          >
                            {emp.job_title_name || '—'} ·{' '}
                            <span className="font-mono" dir="ltr">
                              {emp.employee_code || emp.phone_number}
                            </span>
                          </div>
                        </div>
                        {selected && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 flex-wrap">
                {mgrModalUnit.manager_employee_id ? (
                  <button
                    type="button"
                    disabled={mgrSaving}
                    onClick={() => handleSaveManager(null)}
                    className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    إزالة المدير الحالي
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMgrModalUnit(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    disabled={mgrSaving || mgrSelectedId === null}
                    onClick={() => handleSaveManager(mgrSelectedId)}
                    className="px-5 py-2 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] border border-[#BBA168] text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {mgrSaving ? 'جاري الحفظ...' : 'حفظ وتعيين المدير'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
