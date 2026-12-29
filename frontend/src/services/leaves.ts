import axios from 'axios';
import { api, extractErrorMessage } from '../lib/api';
import type {
  ApprovalLogRead,
  ApproveRequest,
  AdjustRequest,
  BalanceRead,
  ExpireResult,
  GrantRequest,
  GrantResult,
  HRDirectDecisionCreate,
  LeaveFormRead,
  LeaveFormUploadItem,
  LeaveRequestCreate,
  LeaveRequestListParams,
  LeaveRequestRead,
  MyLeavesParams,
  RecalcRequest,
  RejectRequest,
  TransactionRead,
  ManagerApproveRequest,
  TeamLeaveView,
} from '../types/leaves'; 
  


// ------------------------------------------------ Utilities (reused from importsExports)
function extractFilenameFromHeader(
  disposition: string | undefined,
  fallback: string
): string {
  if (!disposition) return fallback;
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1].replace(/"/g, '').trim());
    } catch {
      return match[1].replace(/"/g, '').trim();
    }
  }
  return fallback;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

/** استخراج رسالة الخطأ العربية عند فشل طلبات تنزيل الملفات (Blob) */
export async function extractBlobError(err: unknown): Promise<string> {
  if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
    try {
      const text = await err.response.data.text();
      const parsed = JSON.parse(text) as { detail?: string };
      if (parsed?.detail) return parsed.detail;
    } catch {
      // في حال لم يكن الرد JSON
    }
  }
  return extractErrorMessage(err).summary;
}

// ======================================== LEAVE REQUESTS
/**
 * POST /leave-requests — الموظف يقدّم طلب إجازة.
 * Returns 201 → LeaveRequestRead
 */
export async function createLeaveRequest(
  data: LeaveRequestCreate
): Promise<LeaveRequestRead> {
  const res = await api.post<LeaveRequestRead>('/leave-requests', data);
  return res.data;
}

/**
 * GET /leave-requests/mine — طلباتي (الموظف نفسه)
 */
export async function fetchMyLeaveRequests(
  params?: MyLeavesParams
): Promise<LeaveRequestRead[]> {
  const res = await api.get<LeaveRequestRead[]>('/leave-requests/mine', {
    params,
  });
  return res.data;
}

/**
 * GET /leave-requests — HR/Admin list (filterable)
 */
export async function fetchLeaveRequestsForHR(
  params?: LeaveRequestListParams
): Promise<LeaveRequestRead[]> {
  const res = await api.get<LeaveRequestRead[]>('/leave-requests', { params });
  return res.data;
}

/** GET /leave-requests/export.xlsx — تصدير الإجازات (الأدمن و HR المركزية فقط) */
export async function downloadLeaveRequestsExport(
  params?: LeaveRequestListParams
): Promise<void> {
  const res = await api.get<Blob>('/leave-requests/export.xlsx', {
    params,
    responseType: 'blob',
    timeout: 60000,
  });
  const filename = extractFilenameFromHeader(
    res.headers['content-disposition'],
    `leaves_export_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
  triggerBrowserDownload(res.data, filename);
}
/**
 * POST /leave-requests/hr-decisions — HR يسجّل إجازة بقرار مباشر
 * multipart/form-data: employee_id, leave_type_code, start_date, end_date,
 * hr_decision_number, reason?, notes?, file (required PDF/image)
 */
export async function createHRDirectDecision(
  data: HRDirectDecisionCreate,
  file: File
): Promise<LeaveRequestRead> {
  const formData = new FormData();
  formData.append('employee_id', String(data.employee_id));
  formData.append('leave_type_code', data.leave_type_code);
  formData.append('start_date', data.start_date);
  formData.append('end_date', data.end_date);
  formData.append('hr_decision_number', data.hr_decision_number);
  if (data.reason?.trim()) formData.append('reason', data.reason);
  if (data.notes?.trim()) formData.append('notes', data.notes);
  formData.append('file', file);

  const res = await api.post<LeaveRequestRead>(
    '/leave-requests/hr-decisions',
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  );
  return res.data;
}

/**
 * GET /leave-requests/{id}
 */
export async function fetchLeaveRequestDetail(
  requestId: number
): Promise<LeaveRequestRead> {
  const res = await api.get<LeaveRequestRead>(`/leave-requests/${requestId}`);
  return res.data;
}

/**
 * GET /leave-requests/{id}/logs
 */
export async function fetchLeaveRequestLogs(
  requestId: number
): Promise<ApprovalLogRead[]> {
  const res = await api.get<ApprovalLogRead[]>(
    `/leave-requests/${requestId}/logs`
  );
  return res.data;
}

/**
 * GET /leave-requests/{id}/paper — تنزيل ملف الورقة المرفوع (Blob)
 */
export async function downloadLeaveRequestPaper(requestId: number): Promise<void> {
  const res = await api.get<Blob>(`/leave-requests/${requestId}/paper`, {
    responseType: 'blob',
  });
  const filename = extractFilenameFromHeader(
    res.headers['content-disposition'],
    `leave_${requestId}_paper.pdf`
  );
  triggerBrowserDownload(res.data, filename);
}

/**
 * POST /leave-requests/{id}/paper — رفع ملف الورقة الموقّعة
 */
export async function uploadLeaveRequestPaper(
  requestId: number,
  file: File
): Promise<LeaveRequestRead> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post<LeaveRequestRead>(
    `/leave-requests/${requestId}/paper`,
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  );
  return res.data;
}

/**
 * POST /leave-requests/{id}/cancel — الموظف يلغي طلبه
 */
export async function cancelLeaveRequest(
  requestId: number
): Promise<LeaveRequestRead> {
  const res = await api.post<LeaveRequestRead>(
    `/leave-requests/${requestId}/cancel`
  );
  return res.data;
}

/**
 * POST /leave-requests/{id}/approve — HR يعتمد
 */
export async function approveLeaveRequest(
  requestId: number,
  data: ApproveRequest
): Promise<LeaveRequestRead> {
  const res = await api.post<LeaveRequestRead>(
    `/leave-requests/${requestId}/approve`,
    data
  );
  return res.data;
}

/**
 * POST /leave-requests/{id}/reject — HR يرفض
 */
export async function rejectLeaveRequest(
  requestId: number,
  data: RejectRequest
): Promise<LeaveRequestRead> {
  const res = await api.post<LeaveRequestRead>(
    `/leave-requests/${requestId}/reject`,
    data
  );
  return res.data;
}

/** GET /leave-requests/team — طلبات فريق المدير المباشر */
export async function fetchTeamLeaveRequests(params?: {
  view?: TeamLeaveView;
  skip?: number;
  limit?: number;
}): Promise<LeaveRequestRead[]> {
  const res = await api.get<LeaveRequestRead[]>('/leave-requests/team', { params });
  return res.data;
}

/** POST /leave-requests/{id}/manager-approve — قبول المدير وإحالة لـ HR */
export async function managerApproveLeaveRequest(
  requestId: number,
  data: ManagerApproveRequest = {}
): Promise<LeaveRequestRead> {
  const res = await api.post<LeaveRequestRead>(
    `/leave-requests/${requestId}/manager-approve`,
    data
  );
  return res.data;
}

/** POST /leave-requests/{id}/manager-reject — رفض المدير وتحرير الرصيد */
export async function managerRejectLeaveRequest(
  requestId: number,
  data: RejectRequest
): Promise<LeaveRequestRead> {
  const res = await api.post<LeaveRequestRead>(
    `/leave-requests/${requestId}/manager-reject`,
    data
  );
  return res.data;
}
/**
 * POST /leave-requests/maintenance/expire-overdue — ADMIN فقط: رفض الطلبات المنتهية
 */
export async function expireOverdueLeaveRequests(): Promise<ExpireResult> {
  const res = await api.post<ExpireResult>('/leave-requests/maintenance/expire-overdue');
  return res.data;
}

// ======================================== LEAVE BALANCES
/**
 * GET /leave-balances/me — أرصدتي (الموظف)
 */
export async function fetchMyLeaveBalances(
  year?: number
): Promise<BalanceRead[]> {
  const res = await api.get<BalanceRead[]>('/leave-balances/me', {
    params: year ? { year } : undefined,
  });
  return res.data;
}

/**
 * GET /leave-balances?employee_id=X — HR/Admin يستعرض أرصدة موظف
 */
export async function fetchEmployeeBalances(
  employeeId: number,
  year?: number
): Promise<BalanceRead[]> {
  const res = await api.get<BalanceRead[]>('/leave-balances', {
    params: { employee_id: employeeId, year },
  });
  return res.data;
}

/**
 * GET /leave-balances/{balance_id}/transactions — سجل الحركات (Ledger)
 */
export async function fetchBalanceTransactions(
  balanceId: number
): Promise<TransactionRead[]> {
  const res = await api.get<TransactionRead[]>(
    `/leave-balances/${balanceId}/transactions`
  );
  return res.data;
}

/**
 * POST /leave-balances/grants — منح رصيد سنوي (CENTRAL_ADMIN فقط)
 */
export async function grantLeaveBalances(
  data: GrantRequest
): Promise<GrantResult> {
  const res = await api.post<GrantResult>('/leave-balances/grants', data);
  return res.data;
}

/**
 * POST /leave-balances/recalculate — إعادة حساب رصيد موظف
 */
export async function recalculateBalance(
  data: RecalcRequest
): Promise<BalanceRead> {
  const res = await api.post<BalanceRead>('/leave-balances/recalculate', data);
  return res.data;
}

/**
 * POST /leave-balances/adjust — تعديل رصيد يدوي
 */
export async function adjustBalance(data: AdjustRequest): Promise<BalanceRead> {
  const res = await api.post<BalanceRead>('/leave-balances/adjust', data);
  return res.data;
}

// ======================================== LEAVE FORMS (PDF Templates)
/**
 * GET /leave-forms — قائمة النماذج
 */
export async function fetchLeaveFormTemplates(): Promise<LeaveFormRead[]> {
  const res = await api.get<LeaveFormRead[]>('/leave-forms');
  return res.data;
}

/**
 * GET /leave-forms/{leave_type_code} — تنزيل نموذج ورقي PDF
 */
export async function downloadLeaveFormTemplate(
  leaveTypeCode: string
): Promise<void> {
  const res = await api.get<Blob>(`/leave-forms/${leaveTypeCode}`, {
    responseType: 'blob',
  });
  const filename = extractFilenameFromHeader(
    res.headers['content-disposition'],
    `leave_form_${leaveTypeCode.toUpperCase()}.pdf`
  );
  triggerBrowserDownload(res.data, filename);
}

/**
 * POST /leave-forms — رفع ملف نماذج متعدد الصفحات وتقسيمه
 * multipart: file (required), page_map? (optional string "TYPE=1,TYPE2=2,...")
 */
export async function uploadLeaveFormTemplates(
  file: File,
  pageMap?: string
): Promise<LeaveFormUploadItem[]> {
  const formData = new FormData();
  formData.append('file', file);
  if (pageMap?.trim()) formData.append('page_map', pageMap.trim());

  const res = await api.post<LeaveFormUploadItem[]>('/leave-forms', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

/**
 * DELETE /leave-forms/{leave_type_code} — حذف نموذج ورقي
 */
export async function deleteLeaveFormTemplate(
  leaveTypeCode: string
): Promise<void> {
  await api.delete(`/leave-forms/${leaveTypeCode}`);
}
