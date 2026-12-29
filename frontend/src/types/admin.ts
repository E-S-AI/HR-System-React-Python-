import type { ScopeCreate, ScopeRead } from './org';

export interface UserCreate {
  employee_id: number;
  password: string;
  phone_number?: string | null;
}

export interface UserCreated {
  id: number;
  phone_number: string;
  employee_id: number | null;
  static_pin: string; // shown once
}

export interface StaffCreate {
  phone_number: string;
  password: string;
  role_code: 'CENTRAL_ADMIN' | 'CENTRAL_HR' | 'DIRECTORATE_HR';
  employee_id?: number | null;
  org_unit_id?: number | null;
  governorate_code?: string | null;
  include_sub_units?: boolean;
}

export interface PasswordReset {
  new_password: string;
}

export interface PhoneUpdatePayload {
  phone_number: string;
  sync_employee_phone?: boolean;
}

export interface UserDeleteResult {
  id: number;
  mode: 'hard_deleted' | 'archived_unlinked';
  message: string;
}

export interface BulkUserCreateRequest {
  password_mode: 'shared' | 'random';
  shared_password?: string | null;
  governorate_code?: string | null;
  org_unit_id?: number | null;
  include_sub_units?: boolean;
  limit?: number;
  dry_run?: boolean;
}

export interface BulkSkippedItem {
  employee_id: number;
  employee_code?: string | null;
  full_name: string;
  phone_number?: string | null;
  reason: string;
}

export interface BulkUserCreateResult {
  dry_run: boolean;
  eligible_count: number;
  created_count: number;
  skipped_count: number;
  skipped: BulkSkippedItem[];
  excel_base64: string | null;
  filename: string | null;
}

export interface PinResetResponse {
  static_pin: string;
}

export interface StatusUpdate {
  is_active: boolean;
}

export interface UserRead {
  id: number;
  phone_number: string;
  employee_id: number | null;
  employee_name?: string | null;
  employee_code?: string | null;
  is_active: boolean;
  locked_until: string | null;
  last_login_at: string | null;
  roles: string[];
}

export interface AuditLogRead {
  id: number;
  user_id: number | null;
  org_unit_id: number | null;
  action_type: string;
  action_type_label_ar: string | null;
  target_table: string;
  target_record_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export interface AuditLogParams {
  user_id?: number;
  action_type?: string;
  target_table?: string;
  date_from?: string;
  date_to?: string;
  skip?: number;
  limit?: number;
}

// Re-export for convenience
export type { ScopeCreate, ScopeRead };