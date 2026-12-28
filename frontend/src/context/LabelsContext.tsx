import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';

export interface LabelItem {
  code: string;
  label_ar: string;
}

type LabelsDictionary = Record<string, Record<string, string>>;

interface LabelsContextType {
  labels: LabelsDictionary;
  getLabel: (group: string, code: string | null | undefined) => string;
  refreshLabels: () => Promise<void>;
}

const FALLBACK_ROLE_LABELS: Record<string, string> = {
  CENTRAL_ADMIN: 'مسؤول النظام المركزي',
  CENTRAL_HR: 'الموارد البشرية المركزية',
  DIRECTORATE_HR: 'موارد بشرية فرعية (مديرية)',
  MANAGER: 'مدير وحدة / موافق مباشر',
  EMPLOYEE: 'موظف',
};

const LabelsContext = createContext<LabelsContextType>({
  labels: {},
  getLabel: (_g, code) => code || '—',
  refreshLabels: async () => {},
});

export function LabelsProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [labels, setLabels] = useState<LabelsDictionary>({
    roles: FALLBACK_ROLE_LABELS,
  });

  const refreshLabels = async () => {
    try {
      const res = await api.get<Record<string, LabelItem[]>>('/lookups/labels');
      const mapped: LabelsDictionary = { roles: FALLBACK_ROLE_LABELS };
      for (const [group, items] of Object.entries(res.data || {})) {
        mapped[group] = {};
        if (Array.isArray(items)) {
          for (const item of items) {
            mapped[group][item.code] = item.label_ar;
          }
        }
      }
      setLabels(mapped);
    } catch {
      // في حال عدم توفر الاتصال نحتفظ بالقيم الافتراضية
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      refreshLabels();
    }
  }, [isAuthenticated]);

  const getLabel = (group: string, code: string | null | undefined): string => {
    if (!code) return '—';
    return labels[group]?.[code] || FALLBACK_ROLE_LABELS[code] || code;
  };

  return (
    <LabelsContext.Provider value={{ labels, getLabel, refreshLabels }}>
      {children}
    </LabelsContext.Provider>
  );
}

export function useLabels() {
  return useContext(LabelsContext);
}