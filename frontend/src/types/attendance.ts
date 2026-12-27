export interface BiometricDeviceCreate {
  device_name: string;
  platform_url?: string | null;
  org_unit_id?: number | null;
  is_active?: boolean;
}

export interface BiometricDeviceUpdate {
  device_name?: string;
  platform_url?: string | null;
  org_unit_id?: number | null;
  is_active?: boolean;
}

export interface BiometricDeviceRead {
  id: number;
  device_name: string;
  platform_url: string | null;
  org_unit_id: number | null;
  last_sync_at: string | null;
  last_sync_status: string | null;
  is_active: boolean;
  created_at: string;
}

export interface AttendanceRecordRead {
  id: number;
  biometric_user_id: string;
  biometric_employee_name: string | null;
  attendance_date: string;
  first_in: string | null;
  last_out: string | null;
  platform_status: string | null;
  platform_directorate: string | null;
  work_schedule_id: number | null;
  employee_id: number | null;
  employee_name: string | null;
  employee_code: string | null;
  linked_leave_request_id: number | null;
  late_minutes: number;
  early_leave_minutes: number;
  is_late_beyond_cutoff: boolean;
  is_early_leave_beyond_cutoff: boolean;
  counted_as_hourly_leave: boolean;
  hourly_leave_minutes_charged: number;
  final_system_status: string | null;
  final_system_status_label_ar: string | null;
  source_type: string;
  source_type_label_ar: string | null;
  import_job_id: number | null;
  reviewed_by_user_id: number | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
}

export interface AttendanceSyncLogRead {
  id: number;
  device_id: number | null;
  sync_source: string;
  sync_source_label_ar: string | null;
  started_at: string;
  finished_at: string | null;
  records_fetched: number;
  records_inserted: number;
  records_duplicated: number;
  unmapped_users_count: number;
  error_details: string | null;
}

export interface AttendanceImportResult {
  import_job_id: number;
  records_fetched: number;
  records_inserted: number;
  records_duplicated: number;
  unmapped_users: Array<{ biometric_user_id: string; biometric_employee_name?: string }>;
  errors: Array<{ row?: number; message: string }>;
}

export interface AttendanceReview {
  review_notes?: string | null;
  final_system_status:
    | 'PRESENT'
    | 'LATE'
    | 'EARLY_LEAVE'
    | 'LATE_AND_EARLY'
    | 'ON_LEAVE'
    | 'ON_MISSION'
    | 'OFFICIAL_HOLIDAY'
    | 'WEEKEND'
    | 'ABSENT'
    | 'MISSING_PUNCH';
}

export interface AttendanceReEvaluateResult {
  evaluated: number;
  deductions_created: number;
  deductions_removed: number;
}

export interface AttendanceListParams {
  date_from?: string;
  date_to?: string;
  employee_id?: number;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface AttendanceReportParams {
  date_from: string;
  date_to: string;
  governorate_code?: string;
  org_unit_id?: number;
  employee_id?: number;
  status?: string;
}

export interface NoPunch72hAlertItem {
  employee_id: number;
  full_name_spaced: string;
  employee_code: string | null;
  governorate_code: string;
  biometric_code: string | null;
  last_punch_at: string | null;
  hours_since_last_punch: number | null;
}

export interface PlatformSyncParams {
  date_from?: string;
  date_to?: string;
  department_id?: number;
  direct_only?: boolean;
  device_id?: number;
}

export interface PlatformSyncResult {
  sync_log_id: number;
  date_from: string;
  date_to: string;
  records_fetched: number;
  records_inserted: number;
  records_updated: number;
  records_skipped_inactive: number;
  unmapped_users_count: number;
}