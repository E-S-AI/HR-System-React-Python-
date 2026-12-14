import { api } from '../lib/api';
import { extractErrorMessage } from '../lib/api';
import type {
  QualificationIn,
  QualificationRead,
  TrainingIn,
  TrainingRead,
} from '../types/employee';
import type {
  AssignmentEnd,
  AssignmentInput,
  AssignmentRead,
  QualificationPatch,
  TrainingPatch,
} from '../types/employeeFiles';

// ------------------------------------------------ المؤهلات العلمية
export async function fetchQualifications(
  employeeId: number
): Promise<QualificationRead[]> {
  const res = await api.get<QualificationRead[]>(
    `/employees/${employeeId}/qualifications`
  );
  return res.data;
}

export async function addQualification(
  employeeId: number,
  payload: QualificationIn
): Promise<QualificationRead> {
  const res = await api.post<QualificationRead>(
    `/employees/${employeeId}/qualifications`,
    payload
  );
  return res.data;
}

export async function patchQualification(
  employeeId: number,
  qualificationId: number,
  payload: QualificationPatch
): Promise<QualificationRead> {
  const res = await api.patch<QualificationRead>(
    `/employees/${employeeId}/qualifications/${qualificationId}`,
    payload
  );
  return res.data;
}

export async function deleteQualification(
  employeeId: number,
  qualificationId: number
): Promise<void> {
  await api.delete(`/employees/${employeeId}/qualifications/${qualificationId}`);
}

// ------------------------------------------------ الدورات التدريبية
export async function fetchTrainings(
  employeeId: number
): Promise<TrainingRead[]> {
  const res = await api.get<TrainingRead[]>(`/employees/${employeeId}/trainings`);
  return res.data;
}

export async function addTraining(
  employeeId: number,
  payload: TrainingIn
): Promise<TrainingRead> {
  const res = await api.post<TrainingRead>(
    `/employees/${employeeId}/trainings`,
    payload
  );
  return res.data;
}

export async function patchTraining(
  employeeId: number,
  trainingId: number,
  payload: TrainingPatch
): Promise<TrainingRead> {
  const res = await api.patch<TrainingRead>(
    `/employees/${employeeId}/trainings/${trainingId}`,
    payload
  );
  return res.data;
}

export async function deleteTraining(
  employeeId: number,
  trainingId: number
): Promise<void> {
  await api.delete(`/employees/${employeeId}/trainings/${trainingId}`);
}

// ------------------------------------------------ التكليفات والنقل
export async function fetchAssignments(
  employeeId: number
): Promise<AssignmentRead[]> {
  const res = await api.get<AssignmentRead[]>(
    `/employees/${employeeId}/assignments`
  );
  return res.data;
}

export async function startAssignment(
  employeeId: number,
  payload: AssignmentInput
): Promise<AssignmentRead> {
  const res = await api.post<AssignmentRead>(
    `/employees/${employeeId}/assignments`,
    payload
  );
  return res.data;
}

export async function renewAssignment(
  employeeId: number,
  payload: AssignmentInput
): Promise<AssignmentRead> {
  const res = await api.post<AssignmentRead>(
    `/employees/${employeeId}/assignments/renew`,
    payload
  );
  return res.data;
}

export async function endAssignment(
  employeeId: number,
  payload: AssignmentEnd
): Promise<AssignmentRead> {
  const res = await api.post<AssignmentRead>(
    `/employees/${employeeId}/assignments/end`,
    payload
  );
  return res.data;
}

// ------------------------------------------------ ملفات PDF المرفقة
type PdfKind = 'qualifications' | 'trainings' | 'assignments';

export async function uploadIdCardPdf(employeeId: number, file: File): Promise<void> {
  const formData = new FormData();
  formData.append('file', file);
  await api.post(`/employees/${employeeId}/id-card-pdf`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export function idCardPdfUrl(employeeId: number, inline = false): string {
  const base = `/api/employees/${employeeId}/id-card-pdf`;
  return inline ? `${base}?inline=true` : base;
}

export async function uploadEntityPdf(
  employeeId: number,
  kind: PdfKind,
  entityId: number,
  file: File
): Promise<void> {
  const formData = new FormData();
  formData.append('file', file);
  await api.post(`/employees/${employeeId}/${kind}/${entityId}/pdf`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export function entityPdfUrl(
  employeeId: number,
  kind: PdfKind,
  entityId: number,
  inline = false
): string {
  const base = `/api/employees/${employeeId}/${kind}/${entityId}/pdf`;
  return inline ? `${base}?inline=true` : base;
}

// ------------------------------------------------ المعاينة والتنزيل الآمن (Authorization: Bearer)
/** استخراج رسالة الخطأ العربية من ردّ Blob عند فشل التنزيل */
async function blobErrorMessage(err: unknown): Promise<string> {
  if (isAxiosError(err) && err.response?.data instanceof Blob) {
    try {
      const text = await err.response.data.text();
      const parsed = JSON.parse(text) as { detail?: string };
      if (parsed?.detail) return parsed.detail;
    } catch {
      // ليست JSON
    }
  }
  return extractErrorMessage(err).summary;
}

function isAxiosError(err: unknown): err is { response?: { data?: unknown } } & Error {
  return (
    typeof err === 'object' &&
    err !== null &&
    'isAxiosError' in err &&
    (err as { isAxiosError?: boolean }).isAxiosError === true
  );
}

/** جلب ملف PDF محمي عبر api instance ثم فتحه في تبويب جديد (Blob URL) */
export async function openPdfBlob(url: string): Promise<void> {
  try {
    const res = await api.get(url, { responseType: 'blob' });
    const blob = res.data as Blob;
    const blobUrl = URL.createObjectURL(blob);
    const win = window.open(blobUrl, '_blank');
    if (!win) {
      // منع النوافذ المنبثقة: تنزيل بديل
      triggerDownload(blob, url.split('/').pop() || 'document.pdf');
    }
    // إبطال الرابط لاحقاً (بعد فتح التبويب)
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  } catch (err) {
    throw new Error(await blobErrorMessage(err));
  }
}

/** جلب ملف PDF محمي ثم تنزيله باسم محدد */
export async function downloadPdfBlob(url: string, filename: string): Promise<void> {
  try {
    const res = await api.get(url, { responseType: 'blob' });
    triggerDownload(res.data as Blob, filename);
  } catch (err) {
    throw new Error(await blobErrorMessage(err));
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}

/** رابط الـ PDF الخاص بالهوية (للاستخدام مع openPdfBlob/downloadPdfBlob) */
export function idCardPdfApiPath(employeeId: number, inline = false): string {
  return `/employees/${employeeId}/id-card-pdf${inline ? '?inline=true' : ''}`;
}

/** رابط PDF لمؤهل/دورة/تكليف عبر api instance (بدون بادئة /api) */
export function entityPdfApiPath(
  employeeId: number,
  kind: PdfKind,
  entityId: number,
  inline = false
): string {
  return `/employees/${employeeId}/${kind}/${entityId}/pdf${inline ? '?inline=true' : ''}`;
}