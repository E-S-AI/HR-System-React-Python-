import axios from 'axios';
import { api, extractErrorMessage } from '../lib/api';
import type {
  EmployeeExportRequest,
  ExportColumnRead,
  ExportFormat,
  ExportLogRead,
  ImportErrorRead,
  ImportJobRead,
  ImportPreview,
} from '../types/importsExports';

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

// ------------------------------------------------ الاستيراد (Imports)
export async function downloadEmployeeTemplate(
  format: ExportFormat = 'xlsx'
): Promise<void> {
  const res = await api.get<Blob>('/imports/employees/template', {
    params: { format },
    responseType: 'blob',
  });
  const fallback =
    format === 'csv' ? 'employees_template.csv' : 'employees_template.xlsx';
  const filename = extractFilenameFromHeader(
    res.headers['content-disposition'],
    fallback
  );
  triggerBrowserDownload(res.data, filename);
}

export async function uploadEmployeesImport(
  file: File,
  sheetName?: string,
  headerRow = 1
): Promise<ImportPreview> {
  const formData = new FormData();
  formData.append('file', file);
  if (sheetName?.trim()) {
    formData.append('sheet_name', sheetName.trim());
  }
  formData.append('header_row', String(headerRow));

  const res = await api.post<ImportPreview>('/imports/employees', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function fetchImportJobs(): Promise<ImportJobRead[]> {
  const res = await api.get<ImportJobRead[]>('/imports');
  return res.data;
}

export async function fetchImportJob(jobId: number): Promise<ImportJobRead> {
  const res = await api.get<ImportJobRead>(`/imports/${jobId}`);
  return res.data;
}

export async function fetchImportJobErrors(
  jobId: number,
  skip = 0,
  limit = 100
): Promise<ImportErrorRead[]> {
  const res = await api.get<ImportErrorRead[]>(`/imports/${jobId}/errors`, {
    params: { skip, limit },
  });
  return res.data;
}

export async function downloadImportErrorsXlsx(jobId: number): Promise<void> {
  const res = await api.get<Blob>(`/imports/${jobId}/errors.xlsx`, {
    responseType: 'blob',
  });
  const filename = extractFilenameFromHeader(
    res.headers['content-disposition'],
    `import_${jobId}_errors.xlsx`
  );
  triggerBrowserDownload(res.data, filename);
}

export async function commitImportJob(jobId: number): Promise<ImportJobRead> {
  const res = await api.post<ImportJobRead>(`/imports/${jobId}/commit`);
  return res.data;
}

// ------------------------------------------------ التصدير (Exports)
export async function fetchExportColumns(): Promise<ExportColumnRead[]> {
  const res = await api.get<ExportColumnRead[]>('/exports/employees/columns');
  return res.data;
}

export async function exportEmployeesFile(
  payload: EmployeeExportRequest
): Promise<void> {
  const res = await api.post<Blob>('/exports/employees', payload, {
    responseType: 'blob',
  });
  const fallback = `employees_export.${payload.file_format}`;
  const filename = extractFilenameFromHeader(
    res.headers['content-disposition'],
    fallback
  );
  triggerBrowserDownload(res.data, filename);
}

export async function fetchExportLogs(limit = 100): Promise<ExportLogRead[]> {
  const res = await api.get<ExportLogRead[]>('/exports/logs', {
    params: { limit },
  });
  return res.data;
}