import axios from 'axios';
import { api, extractErrorMessage } from '../lib/api';
import type {
  AttendanceImportResult,
  AttendanceListParams,
  AttendanceRecordRead,
  AttendanceReEvaluateResult,
  AttendanceReportParams,
  AttendanceReview,
  AttendanceSyncLogRead,
  BiometricDeviceCreate,
  BiometricDeviceRead,
  BiometricDeviceUpdate,
  NoPunch72hAlertItem,
  PlatformSyncParams,
  PlatformSyncResult,
} from '../types/attendance';

// ============= BIOMETRIC DEVICES =============

export async function fetchDevices(): Promise<BiometricDeviceRead[]> {
  const res = await api.get<BiometricDeviceRead[]>('/attendance/devices');
  return res.data;
}

export async function createDevice(
  payload: BiometricDeviceCreate
): Promise<BiometricDeviceRead> {
  const res = await api.post<BiometricDeviceRead>('/attendance/devices', payload);
  return res.data;
}

export async function updateDevice(
  deviceId: number,
  payload: BiometricDeviceUpdate
): Promise<BiometricDeviceRead> {
  const res = await api.patch<BiometricDeviceRead>(
    `/attendance/devices/${deviceId}`,
    payload
  );
  return res.data;
}

export async function deleteDevice(deviceId: number): Promise<void> {
  await api.delete(`/attendance/devices/${deviceId}`);
}

// ============= IMPORT =============

export async function importAttendanceFile(
  file: File,
  deviceId?: number,
  sheetName?: string,
  headerRow?: number
): Promise<AttendanceImportResult> {
  const formData = new FormData();
  formData.append('file', file);
  if (deviceId) formData.append('device_id', String(deviceId));
  if (sheetName) formData.append('sheet_name', sheetName);
  if (headerRow) formData.append('header_row', String(headerRow));

  const res = await api.post<AttendanceImportResult>('/attendance/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

// ============= RECORDS =============

export async function fetchAttendanceRecords(
  params?: AttendanceListParams
): Promise<AttendanceRecordRead[]> {
  const cleanParams: Record<string, string | number> = {};
  if (params?.date_from) cleanParams.date_from = params.date_from;
  if (params?.date_to) cleanParams.date_to = params.date_to;
  if (params?.employee_id) cleanParams.employee_id = params.employee_id;
  if (params?.status) cleanParams.status = params.status;
  if (params?.limit) cleanParams.limit = params.limit;
  if (params?.offset) cleanParams.offset = params.offset;

  const res = await api.get<AttendanceRecordRead[]>('/attendance/records', {
    params: cleanParams,
  });
  return res.data;
}

export async function fetchAttendanceRecord(
  recordId: number
): Promise<AttendanceRecordRead> {
  const res = await api.get<AttendanceRecordRead>(`/attendance/records/${recordId}`);
  return res.data;
}

export async function reviewAttendanceRecord(
  recordId: number,
  payload: AttendanceReview
): Promise<AttendanceRecordRead> {
  const res = await api.post<AttendanceRecordRead>(
    `/attendance/records/${recordId}/review`,
    payload
  );
  return res.data;
}

export async function reEvaluateRecord(recordId: number): Promise<AttendanceRecordRead> {
  const res = await api.post<AttendanceRecordRead>(
    `/attendance/records/${recordId}/re-evaluate`
  );
  return res.data;
}

// ============= BATCH RE-EVALUATE =============

export async function reEvaluateRange(
  dateFrom: string,
  dateTo: string,
  employeeId?: number
): Promise<AttendanceReEvaluateResult> {
  const params: Record<string, string | number> = {
    date_from: dateFrom,
    date_to: dateTo,
  };
  if (employeeId) params.employee_id = employeeId;

  const res = await api.post<AttendanceReEvaluateResult>(
    '/attendance/re-evaluate',
    null,
    { params }
  );
  return res.data;
}

// ============= SYNC LOGS =============

export async function fetchSyncLogs(
  deviceId?: number,
  limit?: number
): Promise<AttendanceSyncLogRead[]> {
  const params: Record<string, number> = {};
  if (deviceId) params.device_id = deviceId;
  if (limit) params.limit = limit;

  const res = await api.get<AttendanceSyncLogRead[]>('/attendance/sync-logs', {
    params,
  });
  return res.data;
}

// ============= PLATFORM API SYNC =============

export async function syncPlatformAttendance(
  params?: PlatformSyncParams
): Promise<PlatformSyncResult> {
  const cleanParams: Record<string, string | number | boolean> = {};
  if (params?.date_from) cleanParams.date_from = params.date_from;
  if (params?.date_to) cleanParams.date_to = params.date_to;
  if (params?.department_id) cleanParams.department_id = params.department_id;
  if (params?.direct_only && params?.department_id) {
    cleanParams.direct_only = true;
  }
  if (params?.device_id) cleanParams.device_id = params.device_id;

  const res = await api.post<PlatformSyncResult>('/attendance/sync', null, {
    params: cleanParams,
  });
  return res.data;
}

// ============= REPORT EXPORT (.xlsx) =============

async function extractAttendanceBlobError(err: unknown): Promise<string> {
  if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
    try {
      const text = await err.response.data.text();
      const parsed = JSON.parse(text) as { detail?: string };
      if (parsed?.detail) return parsed.detail;
    } catch {
      // ignore non-JSON blob
    }
  }
  return extractErrorMessage(err).summary;
}

export async function downloadAttendanceReport(
  params: AttendanceReportParams
): Promise<void> {
  const cleanParams: Record<string, string | number> = {
    date_from: params.date_from,
    date_to: params.date_to,
  };
  if (params.governorate_code) cleanParams.governorate_code = params.governorate_code;
  if (params.org_unit_id) cleanParams.org_unit_id = params.org_unit_id;
  if (params.employee_id) cleanParams.employee_id = params.employee_id;
  if (params.status) cleanParams.status = params.status;

  try {
    const res = await api.get<Blob>('/attendance/report.xlsx', {
      params: cleanParams,
      responseType: 'blob',
    });
    const filename = `attendance_${params.date_from}_${params.date_to}.xlsx`;
    const blobUrl = window.URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  } catch (err) {
    throw new Error(await extractAttendanceBlobError(err));
  }
}

// ============= 72H NO-PUNCH ALERT =============

export async function fetchNoPunch72hAlerts(params?: {
  governorate_code?: string;
  org_unit_id?: number;
}): Promise<NoPunch72hAlertItem[]> {
  const cleanParams: Record<string, string | number> = {};
  if (params?.governorate_code) cleanParams.governorate_code = params.governorate_code;
  if (params?.org_unit_id) cleanParams.org_unit_id = params.org_unit_id;

  const res = await api.get<NoPunch72hAlertItem[]>('/attendance/alerts/no-punch-72h', {
    params: cleanParams,
  });
  return res.data;
}

// ============= EMPLOYEE SELF-SERVICE ATTENDANCE =============

export interface MyAttendanceSummary {
  total_records: number;
  present_days: number;
  absent_days: number;
  late_count: number;
  total_late_minutes: number;
  early_leave_count: number;
  total_early_leave_minutes: number;
  missing_punch_count: number;
  on_leave_days: number;
  on_mission_days: number;
}

export interface MyAttendanceResponse {
  date_from: string;
  date_to: string;
  last_api_sync_at: string | null;
  summary: MyAttendanceSummary;
  records: AttendanceRecordRead[];
}

export async function fetchMyAttendance(params?: {
  date_from?: string;
  date_to?: string;
}): Promise<MyAttendanceResponse> {
  const clean: Record<string, string> = {};
  if (params?.date_from) clean.date_from = params.date_from;
  if (params?.date_to) clean.date_to = params.date_to;
  const res = await api.get<MyAttendanceResponse>('/attendance/me', { params: clean });
  return res.data;
}

export async function downloadMyAttendanceReport(
  dateFrom: string,
  dateTo: string
): Promise<void> {
  try {
    const res = await api.get<Blob>('/attendance/me/report.xlsx', {
      params: { date_from: dateFrom, date_to: dateTo },
      responseType: 'blob',
    });
    const blobUrl = window.URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `my_attendance_${dateFrom}_${dateTo}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  } catch (err) {
    throw new Error(await extractAttendanceBlobError(err));
  }
}