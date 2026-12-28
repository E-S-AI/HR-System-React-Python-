import { api } from '../lib/api';

export interface LeaveTierItem {
  min_service_years: number;
  max_service_years: number | null;
  entitled_days: number;
}

export interface LeavePolicyRead {
  accrual_mode: 'MONTHLY_CUMULATIVE' | 'ANNUAL_UPFRONT';
  accrual_unlock_months: number;
  contract_wait_months: number;
  max_consecutive_admin_days: number;
  allow_advance_borrowing: boolean;
  hourly_min_minutes: number;
  hourly_max_minutes: number;
  current_workday_minutes: number;
  tiers: LeaveTierItem[];
}

export interface LeavePolicyUpdate {
  accrual_mode: 'MONTHLY_CUMULATIVE' | 'ANNUAL_UPFRONT';
  accrual_unlock_months: number;
  contract_wait_months: number;
  max_consecutive_admin_days: number;
  allow_advance_borrowing: boolean;
  hourly_min_minutes: number;
  hourly_max_minutes: number;
  tiers: LeaveTierItem[];
}

export async function fetchLeavePolicy(): Promise<LeavePolicyRead> {
  const res = await api.get<LeavePolicyRead>('/leave-policy');
  return res.data;
}

export async function updateLeavePolicy(
  payload: LeavePolicyUpdate
): Promise<LeavePolicyRead> {
  const res = await api.put<LeavePolicyRead>('/leave-policy', payload);
  return res.data;
}

export async function syncYearBalances(
  year?: number
): Promise<{ year: number; updated_balances: number }> {
  const res = await api.post<{ year: number; updated_balances: number }>(
    '/leave-policy/sync-year-balances',
    null,
    { params: year ? { year } : undefined }
  );
  return res.data;
}