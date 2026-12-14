export type RoleCode = 'CENTRAL_ADMIN' | 'CENTRAL_HR' | 'DIRECTORATE_HR' | 'EMPLOYEE';

export interface LoginRequest {
  phone_number: string;
  password: string;
  pin?: string | null;
  otp?: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type?: string;
  requires_2fa_enrollment?: boolean;
}

export interface UserScopeRead {
  id?: number;
  governorate_code?: string | null;
  org_unit_id?: number | null;
  include_sub_units?: boolean;
}

export interface UserMe {
  id: number;
  phone_number: string;
  full_name?: string | null;
  employee_id?: number | null;
  is_super_admin?: boolean;
  org_unit_id?: number | null;
  org_unit_name?: string | null;
  governorate_code?: string | null;
  is_active: boolean;
  twofa_enabled?: boolean;
  roles: string[];
  scopes?: UserScopeRead[];
}

export interface TwoFASetupResponse {
  setup_token: string;
  secret: string;
  otpauth_uri: string;
  qr_svg_data_uri: string;
}