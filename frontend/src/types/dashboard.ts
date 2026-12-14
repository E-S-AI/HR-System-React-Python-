// Mirrors backend/app/schemas/dashboard.py exactly.

export interface WorkforceKPIs {
  total_employees: number;
  active_employees: number;
  terminated_employees: number;
  permanent_count: number;
  contract_count: number;
  missing_code_count: number;
  missing_biometric_count: number;
  with_account_count: number;
}

export interface LeaveKPIs {
  pending_hr_approval: number;
  awaiting_paper: number;
  expiring_within_12h: number;
  on_leave_today: number;
  on_mission_today: number;
}

export interface ExpiringAssignmentItem {
  employee_id: number;
  full_name_spaced: string;
  employee_code: string | null;
  governorate_code: string;
  assignment_end_date: string;
  days_remaining: number;
}

export interface LockedUserItem {
  user_id: number;
  phone_number: string;
  employee_id: number | null;
  employee_name: string | null;
  locked_until: string;
}

export interface ExpiringLeaveItem {
  request_id: number;
  employee_id: number;
  employee_name: string;
  leave_type_name_ar: string;
  attachment_deadline_at: string;
  hours_remaining: number;
}

export interface NoPunch72hItem {
  employee_id: number;
  full_name_spaced: string;
  employee_code: string | null;
  governorate_code: string;
  biometric_code: string | null;
  last_punch_at: string | null;
  hours_since_last_punch: number | null;
}

export interface PendingLeaveBrief {
  request_id: number;
  employee_id: number;
  employee_name: string;
  employee_code: string | null;
  governorate_code: string;
  leave_type_code: string;
  leave_type_name_ar: string;
  start_date: string;
  end_date: string;
  duration_days: number;
  duration_minutes: number;
  attachment_uploaded_at: string | null;
}

export interface AlertsCenter {
  expiring_assignments: ExpiringAssignmentItem[];
  locked_users: LockedUserItem[];
  expiring_leaves_12h: ExpiringLeaveItem[];
  no_punch_72h_count?: number;
  no_punch_72h?: NoPunch72hItem[];
}

export interface DistributionItem {
  code: string;
  label_ar: string;
  count: number;
}

export interface RecentImportBrief {
  job_id: number;
  original_file_name: string;
  status: string;
  total_rows: number;
  valid_new_rows: number;
  error_rows: number;
  created_at: string;
}

export interface DashboardSummary {
  workforce: WorkforceKPIs;
  leaves: LeaveKPIs;
  alerts: AlertsCenter;
  by_governorate: DistributionItem[];
  by_category: DistributionItem[];
  recent_pending_leaves: PendingLeaveBrief[];
  recent_imports: RecentImportBrief[];
}