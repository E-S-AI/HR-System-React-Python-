import { api } from '../lib/api';
import type {
  HolidayCreate,
  HolidayCreateResult,
  HolidayRead,
  WorkScheduleCreate,
  WorkScheduleRead,
} from '../types/schedules';

// ============= WORK SCHEDULES =============

export async function fetchWorkSchedules(): Promise<WorkScheduleRead[]> {
  const res = await api.get<WorkScheduleRead[]>('/work-schedules');
  return res.data;
}

export async function fetchCurrentSchedule(): Promise<WorkScheduleRead> {
  const res = await api.get<WorkScheduleRead>('/work-schedules/current');
  return res.data;
}

export async function createWorkSchedule(
  payload: WorkScheduleCreate
): Promise<WorkScheduleRead> {
  const res = await api.post<WorkScheduleRead>('/work-schedules', payload);
  return res.data;
}

// ============= PUBLIC HOLIDAYS =============

export async function fetchHolidays(year?: number): Promise<HolidayRead[]> {
  const params: Record<string, number> = {};
  if (year) params.year = year;
  const res = await api.get<HolidayRead[]>('/public-holidays', { params });
  return res.data;
}

export async function createHolidays(payload: HolidayCreate): Promise<HolidayCreateResult> {
  const res = await api.post<HolidayCreateResult>('/public-holidays', payload);
  return res.data;
}

export async function deleteHoliday(holidayId: number): Promise<void> {
  await api.delete(`/public-holidays/${holidayId}`);
}
