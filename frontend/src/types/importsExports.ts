export interface ImportErrorRead {
  row_number: number;
  column_name: string | null;
  raw_value: string | null;
  error_type: string;
  error_type_label_ar: string | null;
  error_message_ar: string;
}

export interface ImportJobRead {
  id: number;
  module_name: string;
  original_file_name: string;
  sheet_name: string | null;
  import_mode: string;
  total_rows: number;
  valid_new_rows: number;
  valid_update_rows: number;
  error_rows: number;
  duplicate_rows: number;
  status: string;
  status_label_ar: string | null;
  column_mapping: Record<string, unknown> | null;
  created_at: string;
  committed_at: string | null;
}

export interface ImportPreview extends ImportJobRead {
  sample_errors: ImportErrorRead[];
}

export interface ExportColumnRead {
  key: string;
  label: string;
  default: boolean;
}

export interface EmployeeExportFilters {
  governorate_code?: string | null;
  org_unit_id?: number | null;
  include_sub_units?: boolean;
  permanent_or_contract?: string | null;
  appointment_category_code?: string | null;
  employment_status?: string | null;
  has_account?: boolean | null;
  state_start_from?: string | null;
  state_start_to?: string | null;
  search?: string | null;
}

export type ExportFormat = 'xlsx' | 'csv';
export type CsvDelimiter = ',' | ';' | '\t';

export interface EmployeeExportRequest {
  filters: EmployeeExportFilters;
  columns?: string[] | null;
  file_format: ExportFormat;
  delimiter: CsvDelimiter;
}

export interface ExportLogRead {
  id: number;
  exported_by_user_id: number;
  module_name: string;
  applied_filters: Record<string, unknown> | null;
  selected_columns: string[] | null;
  exported_rows_count: number;
  exported_at: string;
}