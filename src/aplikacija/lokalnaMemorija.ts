import type { RouteActivityLogEntry } from '../components/AdminRouteReports';
import type { StoreRecord } from '../types/store';
import type {
  AppUser,
  CommercialistDeliveryNote,
  DriverRoutePlan,
} from './vidoviIRuti';

const STORAGE_KEY = 'ag_sembol_stores_v1';
const USERS_STORAGE_KEY = 'ag_sembol_users_v1';
const ROUTES_STORAGE_KEY = 'ag_sembol_driver_routes_v1';
const COMM_NOTES_STORAGE_KEY = 'ag_sembol_comm_notes_v1';
const ACTIVITY_LOGS_STORAGE_KEY = 'ag_sembol_activity_logs_v1';
const CLIENT_UPDATE_TOKEN_KEY = 'ag_sembol_client_update_token_v1';
const ADMIN_PASSWORD_STORAGE_KEY = 'ag_sembol_admin_password_v1';
export const DEFAULT_ADMIN_PASSWORD = '0000';

function citajLista<T>(kluc: string): T[] {
  try {
    const raw = localStorage.getItem(kluc);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadLocalStores(): StoreRecord[] {
  return citajLista<StoreRecord>(STORAGE_KEY);
}

export function loadLocalUsers(): AppUser[] {
  return citajLista<AppUser>(USERS_STORAGE_KEY);
}

export function loadLocalRoutes(): DriverRoutePlan[] {
  return citajLista<DriverRoutePlan>(ROUTES_STORAGE_KEY);
}

export function loadLocalCommNotes(): CommercialistDeliveryNote[] {
  return citajLista<CommercialistDeliveryNote>(COMM_NOTES_STORAGE_KEY);
}

export function loadLocalActivityLogs(): RouteActivityLogEntry[] {
  return citajLista<RouteActivityLogEntry>(ACTIVITY_LOGS_STORAGE_KEY);
}

export function loadLocalAdminPassword(): string {
  try {
    const saved = localStorage.getItem(ADMIN_PASSWORD_STORAGE_KEY);
    return saved && saved.trim() ? saved.trim() : DEFAULT_ADMIN_PASSWORD;
  } catch {
    return DEFAULT_ADMIN_PASSWORD;
  }
}

export function persistLocalAdminPassword(password: string): void {
  try {
    localStorage.setItem(ADMIN_PASSWORD_STORAGE_KEY, password.trim());
  } catch {
    // игнорирај
  }
}

export function getLocalUpdateToken(): string {
  try {
    return localStorage.getItem(CLIENT_UPDATE_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setLocalUpdateToken(token: string): void {
  try {
    localStorage.setItem(CLIENT_UPDATE_TOKEN_KEY, token);
  } catch {
    // игнорирај
  }
}

export function persistLocal(
  nextStores: StoreRecord[],
  nextUsers: AppUser[],
  nextRoutes: DriverRoutePlan[],
  nextCommNotes: CommercialistDeliveryNote[],
  nextLogs: RouteActivityLogEntry[]
): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextStores));
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(nextUsers));
    localStorage.setItem(ROUTES_STORAGE_KEY, JSON.stringify(nextRoutes));
    localStorage.setItem(COMM_NOTES_STORAGE_KEY, JSON.stringify(nextCommNotes));
    localStorage.setItem(ACTIVITY_LOGS_STORAGE_KEY, JSON.stringify(nextLogs));
  } catch {
    // игнорирај ако локалната меморија е полна
  }
}

export function mergeActivityLogs(
  localList: RouteActivityLogEntry[],
  remoteList: RouteActivityLogEntry[]
): RouteActivityLogEntry[] {
  const byId = new Map<string, RouteActivityLogEntry>();
  remoteList.forEach((item) => {
    if (item?.id) byId.set(item.id, item);
  });
  localList.forEach((item) => {
    if (item?.id) {
      const existing = byId.get(item.id);
      byId.set(item.id, existing ? { ...existing, ...item } : item);
    }
  });
  return Array.from(byId.values()).slice(0, 30000);
}
