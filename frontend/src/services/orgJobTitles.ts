import { api } from '../lib/api';

export interface OrgUnitJobTitle {
  id: number;
  org_unit_id: number;
  title_ar: string;
  work_location: string | null;
  is_active: boolean;
}

export interface OrgUnitJobTitleCreate {
  title_ar: string;
  work_location?: string | null;
  is_active?: boolean;
}

export interface OrgUnitJobTitleUpdate {
  title_ar?: string;
  work_location?: string | null;
  is_active?: boolean;
}

let cachedJobTitles: OrgUnitJobTitle[] | null = null;
let inflightPromise: Promise<OrgUnitJobTitle[]> | null = null;

export async function fetchOrgUnitJobTitles(
  includeInactive = false,
  orgUnitId?: number
): Promise<OrgUnitJobTitle[]> {
  const params: Record<string, string | number | boolean> = {};
  if (includeInactive) params.include_inactive = true;
  if (orgUnitId !== undefined) params.org_unit_id = orgUnitId;
  const { data } = await api.get<OrgUnitJobTitle[]>('/org-unit-job-titles', { params });
  return data;
}

export async function getCachedOrgUnitJobTitles(
  forceRefresh = false
): Promise<OrgUnitJobTitle[]> {
  if (!forceRefresh && cachedJobTitles !== null) {
    return cachedJobTitles;
  }
  if (!forceRefresh && inflightPromise) {
    return inflightPromise;
  }
  inflightPromise = fetchOrgUnitJobTitles(true)
    .then((data) => {
      cachedJobTitles = data;
      return data;
    })
    .finally(() => {
      inflightPromise = null;
    });
  return inflightPromise;
}

export function invalidateJobTitlesCache(): void {
  cachedJobTitles = null;
}

export async function createOrgUnitJobTitle(
  unitId: number,
  payload: OrgUnitJobTitleCreate
): Promise<OrgUnitJobTitle> {
  const { data } = await api.post<OrgUnitJobTitle>(
    `/org-units/${unitId}/job-titles`,
    payload
  );
  invalidateJobTitlesCache();
  return data;
}

export async function updateOrgUnitJobTitle(
  titleId: number,
  payload: OrgUnitJobTitleUpdate
): Promise<OrgUnitJobTitle> {
  const { data } = await api.patch<OrgUnitJobTitle>(
    `/org-unit-job-titles/${titleId}`,
    payload
  );
  invalidateJobTitlesCache();
  return data;
}

export async function deleteOrgUnitJobTitle(titleId: number): Promise<void> {
  await api.delete(`/org-unit-job-titles/${titleId}`);
  invalidateJobTitlesCache();
}