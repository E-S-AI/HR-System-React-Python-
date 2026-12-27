import { api } from '../lib/api';
import type {
  ChangeLogRead,
  CodeRegeneratePayload,
  CodeRegenerateResult,
  EmployeeCreate,
  EmployeeCreated,
  EmployeeDetail,
  EmployeeListParams,
  EmployeePatch,
  EmployeePatchResult,
  EmployeeRead,
} from '../types/employee';

export async function fetchEmployees(
  params: EmployeeListParams = {}
): Promise<EmployeeRead[]> {
  const cleanParams: Record<string, string | number | boolean> = {};
  if (params.skip !== undefined) cleanParams.skip = params.skip;
  if (params.limit !== undefined) cleanParams.limit = params.limit;
  if (params.search?.trim()) cleanParams.search = params.search.trim();
  if (params.governorate_code) cleanParams.governorate_code = params.governorate_code;
  if (params.org_unit_id) cleanParams.org_unit_id = params.org_unit_id;
  if (params.permanent_or_contract) {
    cleanParams.permanent_or_contract = params.permanent_or_contract;
  }
  if (params.employment_status) cleanParams.employment_status = params.employment_status;
  if (params.has_account !== undefined) cleanParams.has_account = params.has_account;
  if (params.sort_by) cleanParams.sort_by = params.sort_by;

  const res = await api.get<EmployeeRead[]>('/employees', { params: cleanParams });
  return res.data;
}

export async function createEmployee(
  payload: EmployeeCreate
): Promise<EmployeeCreated> {
  const res = await api.post<EmployeeCreated>('/employees', payload);
  return res.data;
}

export async function fetchEmployeeDetail(
  employeeId: number
): Promise<EmployeeDetail> {
  const res = await api.get<EmployeeDetail>(`/employees/${employeeId}`);
  return res.data;
}

export async function patchEmployee(
  employeeId: number,
  payload: EmployeePatch
): Promise<EmployeePatchResult> {
  const res = await api.patch<EmployeePatchResult>(`/employees/${employeeId}`, payload);
  return res.data;
}

export async function fetchEmployeeChanges(
  employeeId: number,
  skip = 0,
  limit = 100
): Promise<ChangeLogRead[]> {
  const res = await api.get<ChangeLogRead[]>(`/employees/${employeeId}/changes`, {
    params: { skip, limit },
  });
  return res.data;
}

export async function assignAppointmentCategory(
  employeeId: number,
  categoryCode: string
): Promise<EmployeeDetail> {
  const res = await api.post<EmployeeDetail>(
    `/employees/${employeeId}/appointment-category`,
    { category_code: categoryCode }
  );
  return res.data;
}

export async function regenerateEmployeeCode(
  employeeId: number,
  payload: CodeRegeneratePayload
): Promise<CodeRegenerateResult> {
  const res = await api.post<CodeRegenerateResult>(
    `/employees/${employeeId}/regenerate-code`,
    payload
  );
  return res.data;
}