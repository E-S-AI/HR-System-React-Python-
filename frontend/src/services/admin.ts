import { api } from '../lib/api';
import type { ScopeCreate, ScopeRead } from '../types/org';
import type {
  AuditLogParams,
  AuditLogRead,
  BulkUserCreateRequest,
  BulkUserCreateResult,
  PasswordReset,
  PhoneUpdatePayload,
  PinResetResponse,
  StaffCreate,
  UserCreate,
  UserCreated,
  UserDeleteResult,
  UserRead,
} from '../types/admin';

// ============= USERS =============

export async function createEmployeeAccount(payload: UserCreate): Promise<UserCreated> {
  const res = await api.post<UserCreated>('/users', payload);
  return res.data;
}

export async function createStaffAccount(payload: StaffCreate): Promise<UserCreated> {
  const res = await api.post<UserCreated>('/users/staff', payload);
  return res.data;
}

export async function fetchUsers(skip = 0, limit = 50): Promise<UserRead[]> {
  const res = await api.get<UserRead[]>('/users', { params: { skip, limit } });
  return res.data;
}

export async function updateUserPhone(
  userId: number,
  payload: PhoneUpdatePayload
): Promise<UserRead> {
  const res = await api.patch<UserRead>(`/users/${userId}/phone`, payload);
  return res.data;
}

export async function deleteUserAccount(userId: number): Promise<UserDeleteResult> {
  const res = await api.delete<UserDeleteResult>(`/users/${userId}`);
  return res.data;
}

export async function bulkCreateEmployeeAccounts(
  payload: BulkUserCreateRequest
): Promise<BulkUserCreateResult> {
  const res = await api.post<BulkUserCreateResult>('/users/bulk-create', payload);
  return res.data;
}

export function downloadBase64Excel(base64: string, filename: string): void {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export async function resetPassword(userId: number, payload: PasswordReset): Promise<void> {
  await api.post(`/users/${userId}/reset-password`, payload);
}

export async function resetPin(userId: number): Promise<PinResetResponse> {
  const res = await api.post<PinResetResponse>(`/users/${userId}/reset-pin`);
  return res.data;
}

export async function reset2fa(userId: number): Promise<PinResetResponse> {
  const res = await api.post<PinResetResponse>(`/users/${userId}/reset-2fa`);
  return res.data;
}

export async function unlockUser(userId: number): Promise<void> {
  await api.post(`/users/${userId}/unlock`);
}

export async function updateUserStatus(userId: number, isActive: boolean): Promise<UserRead> {
  const res = await api.patch<UserRead>(`/users/${userId}/status`, { is_active: isActive });
  return res.data;
}

// ============= SCOPES (in org.py) =============

export async function fetchUserScopes(userId: number): Promise<ScopeRead[]> {
  const res = await api.get<ScopeRead[]>(`/users/${userId}/scopes`);
  return res.data;
}

export async function addUserScope(userId: number, payload: ScopeCreate): Promise<ScopeRead> {
  const res = await api.post<ScopeRead>(`/users/${userId}/scopes`, payload);
  return res.data;
}

export async function removeUserScope(userId: number, scopeId: number): Promise<void> {
  await api.delete(`/users/${userId}/scopes/${scopeId}`);
}

// ============= AUDIT LOGS =============

export async function fetchAuditLogs(params: AuditLogParams = {}): Promise<AuditLogRead[]> {
  const cleanParams: Record<string, string | number> = {};
  if (params.user_id) cleanParams.user_id = params.user_id;
  if (params.action_type) cleanParams.action_type = params.action_type;
  if (params.target_table) cleanParams.target_table = params.target_table;
  if (params.date_from) cleanParams.date_from = params.date_from;
  if (params.date_to) cleanParams.date_to = params.date_to;
  if (params.skip !== undefined) cleanParams.skip = params.skip;
  if (params.limit !== undefined) cleanParams.limit = params.limit;

  const res = await api.get<AuditLogRead[]>('/audit-logs', { params: cleanParams });
  return res.data;
}