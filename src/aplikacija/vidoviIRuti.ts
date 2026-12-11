import type { RouteActivityLogEntry } from '../components/AdminRouteReports';
import type { StoreRecord } from '../types/store';

export type UserRole =
  | 'driver'
  | 'commercialist'
  | 'warehouse'
  | 'supervizor'
  | 'administracija';

export type AppUser = {
  id: string;
  username: string;
  password: string;
  role: UserRole;
  name?: string;
};

export type DelayReasonType =
  | 'Не ја сака робата'
  | 'Нема пари'
  | 'Затворен дуќан'
  | 'Погрешна локација'
  | 'Останато';

export type UnloadedReasonType =
  | 'Нема место'
  | 'Не е во рута за носење'
  | 'Шоферот не ја зел'
  | 'Опис';

export type DriverRouteStop = {
  storeId: string;
  deliveryStatus?: 'pending' | 'completed' | 'delayed';
  delayReason?: DelayReasonType;
  delayNote?: string;
  warehouseStatus?: 'pending' | 'loaded' | 'unloaded';
  unloadedReason?: UnloadedReasonType;
  unloadedNote?: string;
};

export type DriverRoutePlan = {
  id: string;
  driverUsername: string;
  createdAt: number;
  updatedAt: number;
  isActive: boolean;
  fullRouteLoaded?: boolean;
  stops: DriverRouteStop[];
};

export type CommercialistDeliveryNote = {
  id: string;
  storeId: string;
  commercialistUsername: string;
  dateKey: string;
  noteText: string;
  createdAt: number;
};

export type RemotePayload = {
  stores: StoreRecord[];
  users: AppUser[];
  driverRoutes?: DriverRoutePlan[];
  commNotes?: CommercialistDeliveryNote[];
  activityLogs?: RouteActivityLogEntry[];
  requiredUpdateToken?: string;
  adminPassword?: string;
  updatedAt?: number;
};

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function timestampToDateKey(ts?: number): string {
  const d = new Date(typeof ts === 'number' && ts > 0 ? ts : Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function extractLatLngFromStore(st: any): { lat?: number; lng?: number } {
  if (!st) return {};
  if (typeof st.lat === 'number' && typeof st.lng === 'number') {
    return { lat: st.lat, lng: st.lng };
  }
  const raw = String(st.location || st.coords || st.coordinates || '').trim();
  const match = raw.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!match) return {};
  const lat = Number.parseFloat(match[1]);
  const lng = Number.parseFloat(match[2]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return {};
  return { lat, lng };
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'driver') return 'Шофер';
  if (role === 'warehouse') return 'Магацин';
  if (role === 'supervizor') return 'Супервизор';
  if (role === 'administracija') return 'Администрација';
  return 'Комерцијалист';
}
