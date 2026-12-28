import { api } from '../lib/api';

export type DocumentCategory = 'POLICY' | 'CIRCULAR';

export interface HrDocumentRead {
  id: number;
  category: DocumentCategory;
  title: string;
  document_number: string | null;
  issue_date: string | null;
  summary: string | null;
  has_file: boolean;
  original_filename: string | null;
  target_governorate_code: string | null;
  is_pinned: boolean;
  created_at: string;
}

export interface HrDocumentCreate {
  category: DocumentCategory;
  title: string;
  document_number?: string;
  issue_date?: string;
  summary?: string;
  target_governorate_code?: string;
  is_pinned?: boolean;
  file?: File | null;
}

export async function fetchDocuments(params?: {
  category?: DocumentCategory;
  search?: string;
}): Promise<HrDocumentRead[]> {
  const clean: Record<string, string> = {};
  if (params?.category) clean.category = params.category;
  if (params?.search?.trim()) clean.search = params.search.trim();
  const res = await api.get<HrDocumentRead[]>('/documents', { params: clean });
  return res.data;
}

export async function createDocument(payload: HrDocumentCreate): Promise<HrDocumentRead> {
  const fd = new FormData();
  fd.append('category', payload.category);
  fd.append('title', payload.title.trim());
  if (payload.document_number?.trim()) {
    fd.append('document_number', payload.document_number.trim());
  }
  if (payload.issue_date) fd.append('issue_date', payload.issue_date);
  if (payload.summary?.trim()) fd.append('summary', payload.summary.trim());
  if (payload.target_governorate_code) {
    fd.append('target_governorate_code', payload.target_governorate_code);
  }
  fd.append('is_pinned', payload.is_pinned ? 'true' : 'false');
  if (payload.file) fd.append('file', payload.file);

  const res = await api.post<HrDocumentRead>('/documents', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function deleteDocument(docId: number): Promise<void> {
  await api.delete(`/documents/${docId}`);
}

export async function openDocumentPdf(docId: number): Promise<void> {
  const res = await api.get<Blob>(`/documents/${docId}/file`, {
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(res.data);
  window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
}

export async function downloadDocumentPdf(
  docId: number,
  filename?: string | null
): Promise<void> {
  const res = await api.get<Blob>(`/documents/${docId}/file`, {
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || `document_${docId}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}