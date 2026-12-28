import { api } from '../lib/api';
import type {
  AppointmentCategory,
  Governorate,
  LeaveType,
  LookupLabelItem,
  OrgImportResult,
  OrgUnit,
  OrgUnitCreate,
  OrgUnitUpdate,
  OrgUnitManagerResult,
} from '../types/org';

export async function fetchOrgUnits(): Promise<OrgUnit[]> {
  const res = await api.get<OrgUnit[]>('/org-units');
  return res.data;
}

export async function createOrgUnit(payload: OrgUnitCreate): Promise<OrgUnit> {
  const res = await api.post<OrgUnit>('/org-units', payload);
  return res.data;
}

export async function updateOrgUnit(
  unitId: number,
  payload: OrgUnitUpdate
): Promise<OrgUnit> {
  const res = await api.patch<OrgUnit>(`/org-units/${unitId}`, payload);
  return res.data;
}

export async function deleteOrgUnit(unitId: number): Promise<void> {
  await api.delete(`/org-units/${unitId}`);
}

export async function assignOrgUnitManager(
  unitId: number,
  managerEmployeeId: number | null
): Promise<OrgUnitManagerResult> {
  const res = await api.put<OrgUnitManagerResult>(`/org-units/${unitId}/manager`, {
    manager_employee_id: managerEmployeeId,
  });
  return res.data;
}
/** GET /org-units/template — تنزيل قالب Excel (Blob) */
export async function downloadOrgUnitsTemplate(): Promise<void> {
  const res = await api.get<Blob>('/org-units/template', { responseType: 'blob' });
  const blobUrl = window.URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = 'org_units_template.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}

/** POST /org-units/import — استيراد ملف Excel للوحدات التنظيمية */
export async function importOrgUnits(file: File): Promise<OrgImportResult> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post<OrgImportResult>('/org-units/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function fetchGovernorates(): Promise<Governorate[]> {
  const res = await api.get<Governorate[]>('/lookups/governorates');
  return res.data;
}

export async function fetchAppointmentCategories(
  employmentType?: string
): Promise<AppointmentCategory[]> {
  const res = await api.get<AppointmentCategory[]>('/lookups/appointment-categories', {
    params: employmentType ? { employment_type: employmentType } : undefined,
  });
  return res.data;
}

export async function fetchLeaveTypes(): Promise<LeaveType[]> {
  const res = await api.get<LeaveType[]>('/lookups/leave-types');
  return res.data;
}

export async function fetchEmployeeFieldValues(
  field: string
): Promise<LookupLabelItem[]> {
  const res = await api.get<LookupLabelItem[]>(
    `/lookups/employee-field-values/${field}`
  );
  return res.data;
}