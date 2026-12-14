export interface WorkScheduleCreate {
  schedule_name_ar: string;
  official_start_time?: string; // HH:MM:SS
  official_end_time?: string;
  late_grace_minutes?: number;
  early_leave_grace_minutes?: number;
  effective_from_date: string; // YYYY-MM-DD
  effective_to_date?: string | null;
}

export interface WorkScheduleRead {
  id: number;
  schedule_name_ar: string;
  official_start_time: string;
  official_end_time: string;
  late_grace_minutes: number;
  early_leave_grace_minutes: number;
  late_cutoff_time: string;
  early_leave_cutoff_time: string;
  workday_minutes: number;
  effective_from_date: string;
  effective_to_date: string | null;
  updated_by_user_id: number | null;
  updated_at: string;
}

export interface HolidayCreate {
  name_ar: string;
  date_from: string; // YYYY-MM-DD
  date_to?: string | null;
}

export interface HolidayRead {
  id: number;
  holiday_date: string;
  name_ar: string;
}

export interface HolidayCreateResult {
  created: HolidayRead[];
  skipped_existing: string[];
  affected_requests: number[];
}
