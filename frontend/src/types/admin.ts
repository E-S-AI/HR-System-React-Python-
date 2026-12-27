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
