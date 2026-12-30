import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { LoginRequest, TokenResponse, UserMe } from '../types/auth';

interface AuthContextType {
  user: UserMe | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (payload: LoginRequest) => Promise<TokenResponse>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: string[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function normalizeUserMe(raw: Record<string, unknown>): UserMe {
  let rolesList: string[] = [];
  if (Array.isArray(raw.roles)) {
    rolesList = raw.roles
      .map((r) =>
        typeof r === 'string'
          ? r
          : String((r as { code?: string; name?: string })?.code || (r as { name?: string })?.name || '')
      )
      .filter(Boolean);
  } else if (typeof raw.role === 'string') {
    rolesList = [raw.role];
  }

  return {
    id: Number(raw.id || 0),
    phone_number: String(raw.phone_number || ''),
    full_name: (raw.full_name as string) || (raw.employee_name as string) || null,
    employee_id: (raw.employee_id as number) ?? null,
    is_super_admin: Boolean(raw.is_super_admin),
    org_unit_id: (raw.org_unit_id as number) ?? null,
    org_unit_name: (raw.org_unit_name as string) ?? null,
    org_level_3: (raw.org_level_3 as string) ?? null,
    job_title_name: (raw.job_title_name as string) ?? null,
    work_start_date: (raw.work_start_date as string) ?? null,
    governorate_code: (raw.governorate_code as string) ?? null,
    is_active: raw.is_active !== false,
    twofa_enabled: Boolean(raw.twofa_enabled ?? raw.is_2fa_enabled ?? false),
    roles: rolesList,
    scopes: Array.isArray(raw.scopes) ? (raw.scopes as UserMe['scopes']) : [],
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserMe | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshUser = async () => {
    const token = localStorage.getItem('hrms_token');
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const res = await api.get<Record<string, unknown>>('/auth/me');
      setUser(normalizeUserMe(res.data));
    } catch {
      localStorage.removeItem('hrms_token');
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (payload: LoginRequest): Promise<TokenResponse> => {
    const cleanPayload: Record<string, string> = {
      phone_number: payload.phone_number.trim(),
      password: payload.password,
    };
    if (payload.pin?.trim()) cleanPayload.pin = payload.pin.trim();
    if (payload.otp?.trim()) cleanPayload.otp = payload.otp.trim();
    if (payload.portal) cleanPayload.portal = payload.portal;

    const res = await api.post<TokenResponse>('/auth/login', cleanPayload);

    // إذا كان الحساب بحاجة لتفعيل 2FA لأول مرة، لا نحفظ توكن enroll كجلسة كاملة
    if (res.data.access_token && !res.data.requires_2fa_enrollment) {
      localStorage.setItem('hrms_token', res.data.access_token);
      await refreshUser();
    }
    return res.data;
  };

  const logout = () => {
    const token = localStorage.getItem('hrms_token');
    if (token) {
      // نمرّر التوكن مباشرة في الترويسة حتى لا يُمسح قبل إرسال الطلب
      api
        .post('/auth/logout', undefined, {
          headers: { Authorization: `Bearer ${token}` },
        })
        .catch(() => {});
    }
    localStorage.removeItem('hrms_token');
    setUser(null);
  };

  const hasRole = (...checkRoles: string[]): boolean => {
    if (!user) return false;
    if (user.is_super_admin) return true;
    return checkRoles.some((r) => user.roles.includes(r));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        refreshUser,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}