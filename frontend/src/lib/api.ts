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
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('hrms_token');
  if (token && config.headers) {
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

const ARABIC_CHAR_RE = /[؀-ۿ]/;
const FORBIDDEN_TECH_PATTERNS = [
  /traceback/i,
  /sqlalchemy/i,
  /psycopg/i,
  /asyncpg/i,
  /backend/i,
  /localhost/i,
  /127\.0\.0\.1/,
  /:8000/,
  /econn/i,
  /axios/i,
  /network error/i,
  /request failed with status/i,
  /timeout of \d+/i,
  /<!doctype/i,
  /<html/i,
  /typeerror/i,
  /referenceerror/i,
  /syntaxerror/i,
];

function isSafeArabicMessage(msg: unknown): msg is string {
  if (typeof msg !== 'string') return false;
  const trimmed = msg.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (!ARABIC_CHAR_RE.test(trimmed)) return false;
  return !FORBIDDEN_TECH_PATTERNS.some((re) => re.test(trimmed));
}

function statusFallbackMessage(status?: number): string {
  if (!status) {
    return 'الخدمة غير متاحة مؤقتاً، يرجى المحاولة بعد قليل.';
  }
  if (status === 400) return 'تعذّر تنفيذ الطلب، يرجى التحقق من البيانات المدخلة.';
  if (status === 401) return 'انتهت جلستك أو بيانات الدخول غير صحيحة، يرجى تسجيل الدخول مجدداً.';
  if (status === 403) return 'ليست لديك صلاحية لتنفيذ هذا الإجراء.';
  if (status === 404) return 'العنصر المطلوب غير موجود أو تم حذفه.';
  if (status === 409) return 'يوجد تعارض مع بيانات مسجلة مسبقاً.';
  if (status === 413) return 'حجم الملف المرفق أكبر من الحد المسموح به.';
  if (status === 422) return 'يرجى التحقق من صحة البيانات المدخلة والمحاولة مرة أخرى.';
  if (status === 423) return 'الحساب مقفل مؤقتاً، يرجى المحاولة لاحقاً أو مراجعة الموارد البشرية.';
  if (status === 429) return 'تم إرسال عدد كبير من الطلبات، يرجى الانتظار قليلاً ثم المحاولة.';
  if (status === 502 || status === 503 || status === 504) {
    return 'النظام قيد التحديث أو غير متاح مؤقتاً، يرجى المحاولة بعد لحظات.';
  }
  if (status >= 500) {
    return 'حدث خلل مؤقت في النظام، يرجى المحاولة مرة أخرى لاحقاً.';
  }
  return 'تعذّر إتمام العملية، يرجى المحاولة مرة أخرى.';
}

/** استخراج رسالة خطأ عربية واضحة ومهذّبة للمستخدم دون تسريب أي تفاصيل تقنية */
export function extractErrorMessage(err: unknown): {
  summary: string;
  fieldErrors: ApiFieldError[];
} {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;

    if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
      return {
        summary: 'استغرق الطلب وقتاً أطول من المعتاد، يرجى المحاولة مرة أخرى.',
        fieldErrors: [],
      };
    }

    if (!err.response) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
          summary: 'لا يوجد اتصال بالإنترنت حالياً، يرجى التحقق من الشبكة والمحاولة مرة أخرى.',
          fieldErrors: [],
        };
      }
      return {
        summary: 'تعذّر الاتصال بالخدمة حالياً، يرجى المحاولة مرة أخرى بعد لحظات.',
        fieldErrors: [],
      };
    }

    const data = err.response.data as
      | { detail?: string | Array<{ msg?: string }>; errors?: ApiFieldError[] }
      | undefined;

    const fieldErrors = Array.isArray(data?.errors) ? data.errors : [];

    if (isSafeArabicMessage(data?.detail)) {
      return { summary: data.detail.trim(), fieldErrors };
    }

    if (Array.isArray(data?.detail) && data.detail.length > 0) {
      const safeMsgs = data.detail
        .map((d) => d.msg)
        .filter((m): m is string => isSafeArabicMessage(m));
      if (safeMsgs.length > 0) {
        return { summary: safeMsgs.join('، '), fieldErrors };
      }
    }

    return { summary: statusFallbackMessage(status), fieldErrors };
  }

  if (err instanceof Error && isSafeArabicMessage(err.message)) {
    return { summary: err.message.trim(), fieldErrors: [] };
  }

  return {
    summary: 'حدث خلل غير متوقع، يرجى المحاولة مرة أخرى.',
    fieldErrors: [],
  };
}
