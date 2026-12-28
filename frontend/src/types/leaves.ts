// ============================================================
// Phase 3 — Leave Requests / Balances / Forms
// Mirrors backend/app/schemas/{leave_request,leave_balance,leave_form}.py
// ============================================================

// ------------------------------ Leave Requests
/** الأنواع التي يمكن للموظف طلبها بنفسه (LeaveRequestCreate.leave_type_code Literal) */
export type EmployeeLeaveTypeCode = 'ADMIN' | 'HOURLY' | 'MISSION';

/** الأنواع التي تُسجّل بقرار مباشر من الموارد البشرية (HRDirectDecisionCreate Literal) */
export type DecisionLeaveTypeCode = 'UNPAID' | 'SICK' | 'MARRIAGE' | 'DEATH' | 'HAJJ';

export const EMPLOYEE_LEAVE_TYPE_CODES: EmployeeLeaveTypeCode[] = [
  'ADMIN',
  'HOURLY',
  'MISSION',
];

export const DECISION_LEAVE_TYPE_CODES: DecisionLeaveTypeCode[] = [
  'UNPAID',
  'SICK',
  'MARRIAGE',
  'DEATH',
  'HAJJ',
];

export interface LeaveRequestCreate {
  leave_type_code: EmployeeLeaveTypeCode;
  start_date: string; // YYYY-MM-DD
  end_date?: string | null;
  start_time?: string | null; // HH:MM
  end_time?: string | null; // HH:MM
  reason?: string | null;
}

export interface LeaveRequestRead {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_code: string | null;
  leave_type_code: string;
  leave_type_name_ar: string;
  entry_source: string;
  entry_source_label_ar: string | null;
  start_date: string;
  end_date: string;
  start_time: string;
  end_time: string;
  duration_days: number;
  duration_minutes: number;
  reason: string | null;
  status: string;
  status_label_ar: string | null;
  paper_uploaded: boolean;
  attachment_uploaded_at: string | null;
  attachment_deadline_at: string | null;
  org_unit_name?: string | null;
  manager_reviewer_id?: number | null;
  manager_reviewer_name?: string | null;
  manager_action_at?: string | null;
  manager_notes?: string | null;
  hr_reviewer_id: number | null;
  hr_action_at: string | null;
  hr_notes: string | null;
  hr_decision_number: string | null;
  created_at: string;
}

export interface ApproveRequest {
  notes?: string | null;
  decision_number?: string | null;
}

export type TeamLeaveView = 'pending' | 'approved' | 'rejected' | 'all';

export interface ManagerApproveRequest {
  notes?: string | null;
}

export interface RejectRequest {
  notes: string; // min_length=3, max_length=1000
}

export interface ApprovalLogRead {
  id: number;
  actor_user_id: number | null;
  from_status: string | null;
  from_status_label_ar: string | null;
  to_status: string;
  to_status_label_ar: string | null;
  action_type: string;
  action_type_label_ar: string | null;
  comment: string | null;
  created_at: string;
}

export interface ExpireResult {
  rejected: number;
}

/**
 * HRDirectDecisionCreate — كل حقولها تُرسل multipart/form-data
 * مع الملف الورقي الإلزامي `file` (JPG/PNG/PDF).
 */
export interface HRDirectDecisionCreate {
  employee_id: number;
  leave_type_code: DecisionLeaveTypeCode;
  start_date: string;
  end_date: string;
  hr_decision_number: string;
  reason?: string | null;
  notes?: string | null;
}

export interface LeaveRequestListParams {
  employee_id?: number;
  status?: string;
  leave_type_code?: string;
  date_from?: string;
  date_to?: string;
  skip?: number;
  limit?: number;
}

export interface MyLeavesParams {
  status?: string;
  year?: number;
  skip?: number;
  limit?: number;
}

// ------------------------------ Leave Balances
export interface BalanceRead {
  id: number;
  employee_id: number;
  leave_type_code: string;
  leave_type_name_ar: string;
  year: number;
  service_years_snapshot: number;
  minutes_per_day: number;
  entitled_minutes: number;
  accrued_minutes?: number;
  accrued_days?: number;
  monthly_accrual_minutes?: number;
  used_minutes: number;
  reserved_minutes: number;
  remaining_minutes: number;
  remaining_days: number;
  accrual_mode?: 'MONTHLY_CUMULATIVE' | 'ANNUAL_UPFRONT' | string;
  is_unlocked?: boolean;
  unlock_date?: string | null;
}

export interface TransactionRead {
  id: number;
  transaction_type: string;
  transaction_type_label_ar: string | null;
  delta_minutes: number;
  notes: string | null;
  created_by_user_id: number | null;
  created_at: string;
}

export interface GrantRequest {
  year: number; // 2000–2100
  employee_id?: number | null;
}

export interface GrantResult {
  year: number;
  created: number;
  minutes_per_day: number;
}

export interface RecalcRequest {
  employee_id: number;
  year: number; // 2000–2100
}

export interface AdjustRequest {
  employee_id: number;
  year: number; // 2000–2100
  delta_minutes: number; // -200000..200000
  notes: string; // min_length=5, max_length=255
}

// ------------------------------ Leave Form Templates
export interface LeaveFormRead {
  code: string;
  name_ar: string;
  allow_employee_request: boolean;
  has_template: boolean;
  updated_at: string | null;
}

export interface LeaveFormUploadItem {
  leave_type_code: string;
  name_ar: string;
  page: number;
  filename: string;
}
