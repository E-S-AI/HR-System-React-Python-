export interface EmployeeRead {
  id: number;
  global_serial_number: number;
  formatted_serial: string;
  employee_code: string | null;
  governorate_code: string;
  org_unit_id: number | null;
  appointment_category_code: string | null;
  biometric_code: string | null;
  first_name: string;
  father_name: string | null;
  last_name: string;
  full_name_spaced: string;
  national_id: string | null;
  phone_number: string;
  job_title_name: string | null;
  permanent_or_contract: string;
  employment_status: string | null;
  state_start_date: string;
  termination_date: string | null;
  created_at: string;
  is_biometric_exempt?: boolean;
  biometric_exempt_reason?: string | null;
}

export interface QualificationIn {
  qualification_level: string;
  specialization?: string | null;
  issuing_institution?: string | null;
  graduation_year?: string | null;
  is_hiring_qualification?: boolean;
  notes?: string | null;
}

export interface QualificationRead extends QualificationIn {
  id: number;
  is_hiring_qualification: boolean;
  has_certificate_pdf?: boolean;
}

export interface TrainingIn {
  course_name: string;
  training_provider?: string | null;
  course_date?: string | null;
  duration_text?: string | null;
  notes?: string | null;
}

export interface TrainingRead extends TrainingIn {
  id: number;
  has_certificate_pdf?: boolean;
}

export interface EmployeeShape {
  governorate_code?: string | null;
  appointment_category_code?: string | null;
  biometric_code?: string | null;
  self_registry_number?: number | null;

  first_name?: string | null;
  father_name?: string | null;
  last_name?: string | null;
  mother_full_name?: string | null;
  national_id?: string | null;
  gender?: string | null;
  birth_date?: string | null;
  birth_place?: string | null;

  country?: string | null;
  civil_reg_governorate?: string | null;
  civil_reg_secretariat?: string | null;
  civil_reg_place?: string | null;
  civil_reg_number?: string | null;
  marital_status?: string | null;
  wives_count?: number | null;
  children_count?: number | null;
  children_details?: string | null;
  residence_governorate?: string | null;
  residence_city_region?: string | null;
  residence_address_detail?: string | null;

  org_unit_id?: number | null;

  job_title_name?: string | null;
  central_agency_job_title?: string | null;
  job_classification?: string | null;
  current_job_category?: string | null;
  job_rank?: string | null;
  job_grade?: string | null;
  permanent_or_contract?: string | null;
  employment_pattern?: string | null;
  employment_status?: string | null;
  status_details?: string | null;
  merger_details?: string | null;
  qualifications_excel_raw?: string | null;

  state_start_date?: string | null;
  hire_date?: string | null;
  work_start_date?: string | null;
  ministry_start_date?: string | null;
  termination_date?: string | null;
  assignment_start_date?: string | null;
  assignment_end_date?: string | null;
  assignment_duration?: string | null;
  assignment_renewal_count?: number | null;

  phone_number?: string | null;
  electronic_account?: string | null;
  sham_cash_account?: string | null;
  addition_request_info?: string | null;
  central_notes?: string | null;
}

export interface EmployeeCreate extends EmployeeShape {
  governorate_code: string;
  first_name: string;
  last_name: string;
  phone_number: string;
  state_start_date: string;
  national_id: string;
  sham_cash_account: string;
  qualifications?: QualificationIn[];
  trainings?: TrainingIn[];
  create_account?: { password: string } | null;
  grant_leave_balance?: boolean;
  is_biometric_exempt?: boolean;
  biometric_exempt_reason?: string | null;
}

export interface EmployeePatch extends EmployeeShape {
  change_reason?: string | null;
  is_biometric_exempt?: boolean;
  biometric_exempt_reason?: string | null;
}

export interface EmployeeDetail extends EmployeeShape {
  id: number;
  global_serial_number: number;
  formatted_serial: string;
  employee_code: string | null;
  full_name_spaced: string;
  full_name_underscored: string | null;
  age: number | null;
  org_levels_import_raw: Record<string, unknown> | null;
  qualifications: QualificationRead[];
  trainings: TrainingRead[];
  account_user_id: number | null;
  account_active: boolean | null;
  has_id_card_pdf?: boolean;
  created_at: string;
  updated_at: string;
  updated_by_hr_id: number | null;
  is_biometric_exempt?: boolean;
  biometric_exempt_reason?: string | null;
}

export interface AccountResult {
  user_id: number;
  phone_number: string;
  static_pin: string;
}

export interface EmployeeCreated {
  employee: EmployeeDetail;
  account: AccountResult | null;
  balance_granted: boolean;
  warnings: string[];
}

export interface EmployeePatchResult {
  employee: EmployeeDetail;
  changed_fields: string[];
  balances_recalculated: number;
  account_deactivated: boolean;
}

export interface ChangeLogRead {
  id: number;
  field_name: string;
  field_label_ar: string | null;
  old_value: string | null;
  new_value: string | null;
  change_reason: string | null;
  changed_by_user_id: number;
  changed_at: string;
}

export interface EmployeeListParams {
  skip?: number;
  limit?: number;
  search?: string;
  governorate_code?: string;
  org_unit_id?: number;
  permanent_or_contract?: string;
  employment_status?: string;
  has_account?: boolean;
  sort_by?: 'id' | 'name';
}

export interface CodeRegeneratePayload {
  governorate_code: string;
  appointment_category_code: string;
  reason: string;
}

export interface CodeRegenerateResult {
  employee: EmployeeDetail;
  old_employee_code: string | null;
  new_employee_code: string;
  old_serial: string;
  new_serial: string;
}