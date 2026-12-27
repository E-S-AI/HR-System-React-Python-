import axios, { type AxiosError } from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

// Arabic-Indic (U+0660–U+0669) and Extended/Persian (U+06F0–U+06F9) digits -> ASCII 0-9
const ARABIC_INDIC = /[٠-٩۰-۹]/g;

/** Convert Arabic-Indic / Persian digits to ASCII digits 0-9 */
export function toAsciiDigits(input: string): string {
  if (!input) return input;
  return input.replace(ARABIC_INDIC, (ch) => {
    const code = ch.charCodeAt(0);
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String.fromCharCode(code - base + 0x30);
  });
}

function normalizePayloadDigits(value: unknown): unknown {
  if (typeof value === 'string') {
    return toAsciiDigits(value);
  }
  if (Array.isArray(value)) {
    return value.map(normalizePayloadDigits);
  }
  if (
    value &&
    typeof value === 'object' &&
    !(value instanceof FormData) &&
    !(value instanceof Blob)
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = normalizePayloadDigits(v);
    }
    return out;
  }
  return value;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('hrms_token');
  if (token && config.headers) {
    // لا تستبدل ترويسة Authorization إذا كان الطلب يمرّر توكن خاصاً به (مثل enrollToken لتفعيل 2FA)
    const existingAuth =
      config.headers.get?.('Authorization') ??
      config.headers.Authorization ??
      config.headers.authorization;
    if (!existingAuth) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  if (config.data && !(config.data instanceof FormData)) {
    config.data = normalizePayloadDigits(config.data);
  }
  if (config.params) {
    config.params = normalizePayloadDigits(config.params);
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      const isAuthPath = error.config?.url?.includes('/auth/');
      const onLoginPage =
        window.location.pathname === '/login' ||
        window.location.pathname === '/admin/login';
      if (!isAuthPath && !onLoginPage) {
        localStorage.removeItem('hrms_token');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export interface ApiFieldError {
  field: string;
  label?: string;
  message: string;
}

/** استخراج رسالة الخطأ العربية الموحدة من ردود السيرفر (401/403/404/422/500) */
export function extractErrorMessage(err: unknown): {
  summary: string;
  fieldErrors: ApiFieldError[];
} {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as
      | { detail?: string | Array<{ msg?: string }>; errors?: ApiFieldError[] }
      | undefined;

    const fieldErrors = Array.isArray(data?.errors) ? data.errors : [];

    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return { summary: data.detail, fieldErrors };
    }
    if (Array.isArray(data?.detail) && data.detail.length > 0) {
      return {
        summary: data.detail.map((d) => d.msg || 'بيانات غير صالحة').join('، '),
        fieldErrors,
      };
    }
    if (!err.response) {
      return {
        summary: 'تعذر الاتصال بالخادم (تأكد من تشغيل Backend على المنفذ 8000)',
        fieldErrors: [],
      };
    }
  }
  if (err instanceof Error) {
    return { summary: err.message, fieldErrors: [] };
  }
  return { summary: 'حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى', fieldErrors: [] };
}