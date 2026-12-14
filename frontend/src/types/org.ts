export interface OrgUnit {
  id: number;
  code: string;
  name_ar: string;
  level_number: number;
  governorate_code: string | null;
  parent_id: number | null;
  is_active: boolean;
}

export interface OrgTreeNode extends OrgUnit {
  children: OrgTreeNode[];
}

export interface OrgUnitCreate {
  code: string;
  name_ar: string;
  parent_id?: number | null;
  governorate_code?: string | null;
}

export interface OrgUnitUpdate {
  code?: string | null;
  name_ar?: string | null;
  parent_id?: number | null;
  governorate_code?: string | null;
  is_active?: boolean | null;
}

export interface OrgImportResult {
  created: number;
  updated: number;
  errors: Array<{ row?: number; message: string } | string>;
}

export interface ScopeCreate {
  org_unit_id?: number | null;
  governorate_code?: string | null;
  include_sub_units?: boolean;
}

export interface ScopeRead {
  id: number;
  user_id: number;
  org_unit_id: number | null;
  governorate_code: string | null;
  include_sub_units: boolean;
}

export interface Governorate {
  code: string;
  name_ar: string;
  name_en: string;
}

export interface AppointmentCategory {
  code: string;
  label_ar: string;
  employment_type: string;
}

export interface LeaveType {
  code: string;
  name_ar: string;
  allow_employee_request: boolean;
  deducts_balance: boolean;
  min_duration_minutes: number | null;
  max_duration_minutes: number | null;
  enforce_72h_rule: boolean;
}

export interface LookupLabelItem {
  code: string;
  label_ar: string;
}