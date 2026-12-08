import type { StoreRecord } from '../types/store';

export type CommScreen =
  | 'menu'
  | 'route'
  | 'create_select'
  | 'create_edit'
  | 'create_new_manual';

export const SAVED_COMM_ROUTES_KEY = 'ag_sembol_comm_saved_routes_v1';
export const DAILY_COMM_ROUTES_KEY = 'ag_sembol_comm_daily_routes_v1';
export const COMPLETED_COMM_STORES_KEY = 'ag_sembol_comm_completed_v1';

export const WEEKDAYS = [
  'Понеделник',
  'Вторник',
  'Среда',
  'Четврток',
  'Петок',
  'Сабота',
  'Недела',
];

export interface SavedCommRouteTemplate {
  key: string;
  comm: string;
  day: string;
  storeIds: string[];
  updatedAt: number;
}

export interface DailyCommRouteOverride {
  key: string;
  dateKey: string;
  comm: string;
  day: string;
  storeIds: string[];
  updatedAt: number;
}

export function loadSavedTemplates(): Record<string, SavedCommRouteTemplate> {
  try {
    const raw = localStorage.getItem(SAVED_COMM_ROUTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function persistSavedTemplates(
  templates: Record<string, SavedCommRouteTemplate>
) {
  try {
    localStorage.setItem(SAVED_COMM_ROUTES_KEY, JSON.stringify(templates));
  } catch {
    // Игнорирај ако локалната меморија е полна
  }
}

export function loadDailyOverrides(): Record<string, DailyCommRouteOverride> {
  try {
    const raw = localStorage.getItem(DAILY_COMM_ROUTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function persistDailyOverrides(
  overrides: Record<string, DailyCommRouteOverride>
) {
  try {
    localStorage.setItem(DAILY_COMM_ROUTES_KEY, JSON.stringify(overrides));
  } catch {
    // Игнорирај ако локалната меморија е полна
  }
}

export function loadCompletedToday(dateKey: string): string[] {
  try {
    const raw = localStorage.getItem(COMPLETED_COMM_STORES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (parsed && parsed.dateKey === dateKey && Array.isArray(parsed.ids)) {
      return parsed.ids.map(String);
    }
    return [];
  } catch {
    return [];
  }
}

export function persistCompletedToday(dateKey: string, ids: string[]) {
  try {
    localStorage.setItem(
      COMPLETED_COMM_STORES_KEY,
      JSON.stringify({ dateKey, ids })
    );
  } catch {
    // Игнорирај ако локалната меморија е полна
  }
}

export function makeComboKey(comm: string, day: string): string {
  return `${comm.trim().toLowerCase()}|${day.trim().toLowerCase()}`;
}

export function makeDailyKey(dateKey: string, comm: string, day: string): string {
  return `${dateKey}|${makeComboKey(comm, day)}`;
}

export function cleanPhoneHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '#';
}

export function calcDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function getMissingStoreFields(st: any): string[] {
  const missing: string[] = [];
  if (!String(st?.code || '').trim()) missing.push('шифра');
  if (!String(st?.location || '').trim()) missing.push('локација');
  return missing;
}

export function isStoreRecord(item: any): item is StoreRecord {
  return Boolean(item && item.id);
}
