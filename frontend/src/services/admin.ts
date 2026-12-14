import { api } from '../lib/api';
import type { ScopeCreate, ScopeRead } from '../types/org';
import type {
  AuditLogParams,
  AuditLogRead,
  PasswordReset,
  PinResetResponse,
  StaffCreate,
  UserCreate,
  UserCreated,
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
