import React, { useState, useEffect, useCallback, useMemo } from 'react';
import StoresPanel from './components/StoresPanel';
import DriverWorkspace from './components/DriverWorkspace';
import CommercialistWorkspace from './components/CommercialistWorkspace';
import WarehouseWorkspace from './components/WarehouseWorkspace';
import AdminRouteReports, {
  type RouteActivityLogEntry,
} from './components/AdminRouteReports';
import type { StoreRecord, NewStoreInput } from './types/store';
import { LoginEkran } from './login/LoginEkran';
import type { SesijaKorisnik } from './login/loginUpravuvac';
import {
  ispratiIliZacuvajOffline,
  sinhronizirajOfflineRed,
} from './offline/offlineSinhronizacija';
import { SUPERVIZOR_GLAVNO_MENI } from './supervizor/supervizorGlavnoMeni';
import { ADMINISTRACIJA_GLAVNO_MENI } from './administracija/administracijaGlavnoMeni';
import {
  povleciKorisniciIDukaniOdSupabase,
  zacuvajSiteDukaniVoSupabase,
  zacuvajSiteKorisniciVoSupabase,
} from './baza/sinhronizacijaKorisniciIDukani';

const STORAGE_KEY = 'ag_sembol_stores_v1';
const USERS_STORAGE_KEY = 'ag_sembol_users_v1';
const ROUTES_STORAGE_KEY = 'ag_sembol_driver_routes_v1';
const COMM_NOTES_STORAGE_KEY = 'ag_sembol_comm_notes_v1';
const ACTIVITY_LOGS_STORAGE_KEY = 'ag_sembol_activity_logs_v1';
const CLIENT_UPDATE_TOKEN_KEY = 'ag_sembol_client_update_token_v1';
const ADMIN_PASSWORD_STORAGE_KEY = 'ag_sembol_admin_password_v1';
const DEFAULT_ADMIN_PASSWORD = '0000';

const CLOUD_BIN_URL = 'https://api.jsonbin.io/v3/b/6b15ee8575de94618d47ee94';
const CLOUD_API_KEY =
  '$2a$10$.0LxgnbjkqGLLKbEkbk0GONAeIo2NnTg/bQK.f8FwKe8ZFtTr4r/m';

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

type RemotePayload = {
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

function timestampToDateKey(ts?: number): string {
  const d = new Date(typeof ts === 'number' && ts > 0 ? ts : Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function extractLatLngFromStore(st: any): { lat?: number; lng?: number } {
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

function loadLocalStores(): StoreRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalUsers(): AppUser[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalRoutes(): DriverRoutePlan[] {
  try {
    const raw = localStorage.getItem(ROUTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalCommNotes(): CommercialistDeliveryNote[] {
  try {
    const raw = localStorage.getItem(COMM_NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalActivityLogs(): RouteActivityLogEntry[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalAdminPassword(): string {
  try {
    const saved = localStorage.getItem(ADMIN_PASSWORD_STORAGE_KEY);
    return saved && saved.trim() ? saved.trim() : DEFAULT_ADMIN_PASSWORD;
  } catch {
    return DEFAULT_ADMIN_PASSWORD;
  }
}

function persistLocalAdminPassword(password: string): void {
  try {
    localStorage.setItem(ADMIN_PASSWORD_STORAGE_KEY, password.trim());
  } catch {
    // игнорирај
  }
}

function getLocalUpdateToken(): string {
  try {
    return localStorage.getItem(CLIENT_UPDATE_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function setLocalUpdateToken(token: string): void {
  try {
    localStorage.setItem(CLIENT_UPDATE_TOKEN_KEY, token);
  } catch {
    // игнорирај
  }
}

function mergeActivityLogs(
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
  return Array.from(byId.values()).slice(0, 1500);
}

async function fetchFromCloud(): Promise<RemotePayload | null> {
  if (!CLOUD_BIN_URL) return null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (CLOUD_API_KEY) {
    headers['X-Master-Key'] = CLOUD_API_KEY;
  }

  const res = await fetch(CLOUD_BIN_URL, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const json = await res.json();
  const record = json?.record ?? json;

  return {
    stores: Array.isArray(record?.stores) ? record.stores : [],
    users: Array.isArray(record?.users) ? record.users : [],
    driverRoutes: Array.isArray(record?.driverRoutes)
      ? record.driverRoutes
      : [],
    commNotes: Array.isArray(record?.commNotes) ? record.commNotes : [],
    activityLogs: Array.isArray(record?.activityLogs)
      ? record.activityLogs
      : [],
    requiredUpdateToken:
      typeof record?.requiredUpdateToken === 'string'
        ? record.requiredUpdateToken
        : '',
    adminPassword:
      typeof record?.adminPassword === 'string' && record.adminPassword.trim()
        ? record.adminPassword.trim()
        : '',
    updatedAt: typeof record?.updatedAt === 'number' ? record.updatedAt : 0,
  };
}

async function saveToCloud(payload: RemotePayload): Promise<void> {
  if (!CLOUD_BIN_URL) return;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (CLOUD_API_KEY) {
    headers['X-Master-Key'] = CLOUD_API_KEY;
  }

  const res = await fetch(CLOUD_BIN_URL, {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
}

export default function App() {
  const [stores, setStores] = useState<StoreRecord[]>(loadLocalStores);
  const [users, setUsers] = useState<AppUser[]>(loadLocalUsers);
  const [driverRoutes, setDriverRoutes] =
    useState<DriverRoutePlan[]>(loadLocalRoutes);
  const [commNotes, setCommNotes] =
    useState<CommercialistDeliveryNote[]>(loadLocalCommNotes);
  const [activityLogs, setActivityLogs] = useState<RouteActivityLogEntry[]>(
    loadLocalActivityLogs
  );

  const [adminPassword, setAdminPassword] = useState<string>(
    loadLocalAdminPassword
  );
  const [showAdminPassModal, setShowAdminPassModal] = useState<boolean>(false);
  const [newAdminPassInput, setNewAdminPassInput] = useState<string>('');
  const [confirmAdminPassInput, setConfirmAdminPassInput] =
    useState<string>('');

  const [requiredUpdateToken, setRequiredUpdateToken] = useState<string>('');
  const [updateRequiredBanner, setUpdateRequiredBanner] =
    useState<boolean>(false);

  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [adminTab, setAdminTab] = useState<'manage' | 'reports'>('manage');
  const [activeUser, setActiveUser] = useState<AppUser | null>(null);
  const [aktivnaFirmaId, setAktivnaFirmaId] = useState<string>('ag-sembol');

  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const evaluateUpdateRequirement = useCallback((remoteToken?: string) => {
    const cleanRemote = String(remoteToken || '').trim();
    if (!cleanRemote) {
      setUpdateRequiredBanner(false);
      return false;
    }
    const localToken = getLocalUpdateToken();
    if (!localToken) {
      setLocalUpdateToken(cleanRemote);
      setUpdateRequiredBanner(false);
      return false;
    }
    if (localToken !== cleanRemote) {
      setUpdateRequiredBanner(true);
      return true;
    }
    setUpdateRequiredBanner(false);
    return false;
  }, []);

  const handleApplyForcedUpdate = async () => {
    if (requiredUpdateToken) {
      setLocalUpdateToken(requiredUpdateToken);
    }
    try {
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map((name) => caches.delete(name)));
      }
    } catch {
      // игнорирај ако прелистувачот не дозволува caches API
    }
    window.location.reload();
  };

  const persistLocal = useCallback(
    (
      nextStores: StoreRecord[],
      nextUsers: AppUser[],
      nextRoutes: DriverRoutePlan[],
      nextCommNotes: CommercialistDeliveryNote[],
      nextLogs: RouteActivityLogEntry[]
    ) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextStores));
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(nextUsers));
        localStorage.setItem(ROUTES_STORAGE_KEY, JSON.stringify(nextRoutes));
        localStorage.setItem(
          COMM_NOTES_STORAGE_KEY,
          JSON.stringify(nextCommNotes)
        );
        localStorage.setItem(
          ACTIVITY_LOGS_STORAGE_KEY,
          JSON.stringify(nextLogs)
        );
      } catch {
        // игнорирај ако локалната меморија е полна
      }
    },
    []
  );

  const pushState = useCallback(
    async (
      nextStores: StoreRecord[],
      nextUsers: AppUser[],
      nextRoutes: DriverRoutePlan[],
      nextCommNotes: CommercialistDeliveryNote[],
      nextLogs: RouteActivityLogEntry[],
      overrideUpdateToken?: string,
      overrideAdminPass?: string
    ) => {
      persistLocal(
        nextStores,
        nextUsers,
        nextRoutes,
        nextCommNotes,
        nextLogs
      );
      void zacuvajSiteDukaniVoSupabase(nextStores, aktivnaFirmaId);
      void zacuvajSiteKorisniciVoSupabase(nextUsers, aktivnaFirmaId);

      if (overrideAdminPass !== undefined && overrideAdminPass.trim()) {
        persistLocalAdminPassword(overrideAdminPass.trim());
      }
      if (!CLOUD_BIN_URL) return;

      try {
        setIsSyncing(true);
        let mergedLogs = nextLogs;
        let activeToken =
          overrideUpdateToken !== undefined
            ? overrideUpdateToken
            : requiredUpdateToken;
        let activeAdminPass =
          overrideAdminPass !== undefined && overrideAdminPass.trim()
            ? overrideAdminPass.trim()
            : loadLocalAdminPassword();

        try {
          const latestRemote = await fetchFromCloud();
          if (latestRemote?.activityLogs?.length) {
            mergedLogs = mergeActivityLogs(nextLogs, latestRemote.activityLogs);
          }
          if (
            overrideUpdateToken === undefined &&
            latestRemote?.requiredUpdateToken
          ) {
            activeToken = latestRemote.requiredUpdateToken;
          }
          if (
            overrideAdminPass === undefined &&
            latestRemote?.adminPassword &&
            activeAdminPass === DEFAULT_ADMIN_PASSWORD
          ) {
            activeAdminPass = latestRemote.adminPassword.trim();
          }
        } catch {
          // продолжи со локалните податоци
        }

        await saveToCloud({
          stores: nextStores,
          users: nextUsers,
          driverRoutes: nextRoutes,
          commNotes: nextCommNotes,
          activityLogs: mergedLogs,
          requiredUpdateToken: activeToken,
          adminPassword: activeAdminPass,
          updatedAt: Date.now(),
        });
      } catch {
        notify(
          'error',
          'Зачувано локално, но синхронизацијата кон облак-линкот не успеа.'
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [persistLocal, notify, requiredUpdateToken, aktivnaFirmaId]
  );

  const pullLatestFromCloud = useCallback(
    async (showMessage = false): Promise<RemotePayload | null> => {
      await sinhronizirajOfflineRed();

      const odSupabase = await povleciKorisniciIDukaniOdSupabase(
        aktivnaFirmaId
      );

      if (!CLOUD_BIN_URL) {
        if (odSupabase.dukani && odSupabase.dukani.length > 0) {
          setStores(odSupabase.dukani);
        }
        if (odSupabase.korisnici && odSupabase.korisnici.length > 0) {
          setUsers(odSupabase.korisnici);
        }
        if (showMessage) {
          notify('success', 'Повлечени се податоци од Supabase.');
        }
        return null;
      }

      try {
        setIsSyncing(true);
        const remote = await fetchFromCloud();
        if (!remote) return null;
        const nextRoutes = remote.driverRoutes ?? [];
        const nextCommNotes = remote.commNotes ?? [];
        const nextLogs = mergeActivityLogs(
          activityLogs,
          remote.activityLogs ?? []
        );
        const remoteToken = remote.requiredUpdateToken || '';
        setRequiredUpdateToken(remoteToken);
        evaluateUpdateRequirement(remoteToken);

        const localPass = loadLocalAdminPassword();
        if (remote.adminPassword && localPass === DEFAULT_ADMIN_PASSWORD) {
          setAdminPassword(remote.adminPassword);
          persistLocalAdminPassword(remote.adminPassword);
        } else {
          setAdminPassword(localPass);
        }

        const krajniStores =
          odSupabase.dukani && odSupabase.dukani.length > 0
            ? odSupabase.dukani
            : remote.stores;
        const krajniUsers =
          odSupabase.korisnici && odSupabase.korisnici.length > 0
            ? odSupabase.korisnici
            : remote.users;

        setStores(krajniStores);
        setUsers(krajniUsers);
        setDriverRoutes(nextRoutes);
        setCommNotes(nextCommNotes);
        setActivityLogs(nextLogs);
        persistLocal(
          krajniStores,
          krajniUsers,
          nextRoutes,
          nextCommNotes,
          nextLogs
        );
        if (showMessage) {
          notify(
            'success',
            `Повлечени се ${krajniStores.length} дуќани.`
          );
        }
        return remote;
      } catch {
        if (showMessage) {
          notify('error', 'Не може да се повлечат податоци од облак-линкот.');
        }
        return null;
      } finally {
        setIsSyncing(false);
      }
    },
    [
      activityLogs,
      persistLocal,
      notify,
      evaluateUpdateRequirement,
      aktivnaFirmaId,
    ]
  );

  useEffect(() => {
    void pullLatestFromCloud(false);
  }, []);

  const handleBroadcastForceUpdate = async () => {
    const newToken = `upd-${Date.now()}`;
    setRequiredUpdateToken(newToken);
    setLocalUpdateToken(newToken);
    setUpdateRequiredBanner(false);
    await pushState(
      stores,
      users,
      driverRoutes,
      commNotes,
      activityLogs,
      newToken,
      loadLocalAdminPassword()
    );
    notify(
      'success',
      'Активиран е задолжителен Update — сите уреди ќе добијат барање за ажурирање.'
    );
  };

  const handleSaveNewAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNew = newAdminPassInput.trim();
    const cleanConfirm = confirmAdminPassInput.trim();

    if (cleanNew.length < 4) {
      notify('error', 'Новата лозинка мора да има барем 4 знаци.');
      return;
    }
    if (cleanNew !== cleanConfirm) {
      notify('error', 'Лозинките не се совпаѓаат.');
      return;
    }

    setAdminPassword(cleanNew);
    persistLocalAdminPassword(cleanNew);
    setShowAdminPassModal(false);
    setNewAdminPassInput('');
    setConfirmAdminPassInput('');

    await pushState(
      stores,
      users,
      driverRoutes,
      commNotes,
      activityLogs,
      requiredUpdateToken,
      cleanNew
    );
    notify('success', 'Админ лозинката е успешно променета.');
  };

  const handleRecordActivityLog = useCallback(
    (entry: RouteActivityLogEntry) => {
      if (!entry?.id) return;

      setActivityLogs((prev) => {
        const idx = prev.findIndex((item) => item.id === entry.id);
        const updated =
          idx >= 0
            ? prev.map((item, i) => (i === idx ? { ...item, ...entry } : item))
            : [entry, ...prev];
        const trimmed = updated.slice(0, 1500);
        persistLocal(stores, users, driverRoutes, commNotes, trimmed);
        return trimmed;
      });

      void ispratiIliZacuvajOffline('activity_logs', [
        {
          id: entry.id,
          company_id: aktivnaFirmaId,
          date_key: entry.dateKey || getTodayDateKey(),
          username: entry.username,
          role: entry.role,
          store_id: entry.storeId ?? null,
          store_code: entry.storeCode ?? null,
          store_name: entry.storeName ?? null,
          lat: entry.lat ?? null,
          lng: entry.lng ?? null,
          arrived_at: entry.arrivedAt ?? null,
          departed_at: entry.departedAt ?? null,
          duration_minutes: entry.durationMinutes ?? 0,
          leg_distance_km: entry.legDistanceKm ?? 0,
          is_on_planned_route: entry.isOnPlannedRoute ?? true,
          status: entry.status ?? null,
          button_outcome: entry.buttonOutcome ?? null,
          reason_label: entry.reasonLabel ?? null,
          private_admin_note: entry.privateAdminNote ?? null,
        },
      ]);
    },
    [stores, users, driverRoutes, commNotes, persistLocal, aktivnaFirmaId]
  );

  useEffect(() => {
    if (!CLOUD_BIN_URL || activityLogs.length === 0) return;

    const timer = setTimeout(() => {
      void (async () => {
        try {
          let mergedLogs = activityLogs;
          let activeToken = requiredUpdateToken;
          const currentLocalPass = loadLocalAdminPassword();
          let activeAdminPass = currentLocalPass;
          try {
            const latestRemote = await fetchFromCloud();
            if (latestRemote?.activityLogs?.length) {
              mergedLogs = mergeActivityLogs(
                activityLogs,
                latestRemote.activityLogs
              );
            }
            if (latestRemote?.requiredUpdateToken) {
              activeToken = latestRemote.requiredUpdateToken;
              setRequiredUpdateToken(activeToken);
              evaluateUpdateRequirement(activeToken);
            }
            if (
              latestRemote?.adminPassword &&
              currentLocalPass === DEFAULT_ADMIN_PASSWORD
            ) {
              activeAdminPass = latestRemote.adminPassword.trim();
              setAdminPassword(activeAdminPass);
              persistLocalAdminPassword(activeAdminPass);
            }
          } catch {
            // тивко игнорирај
          }
          await saveToCloud({
            stores,
            users,
            driverRoutes,
            commNotes,
            activityLogs: mergedLogs,
            requiredUpdateToken: activeToken,
            adminPassword: activeAdminPass,
            updatedAt: Date.now(),
          });
        } catch {
          // тивко игнорирај при позадински GPS sync
        }
      })();
    }, 10000);

    return () => clearTimeout(timer);
  }, [
    activityLogs,
    stores,
    users,
    driverRoutes,
    commNotes,
    requiredUpdateToken,
    evaluateUpdateRequirement,
  ]);

  const combinedActivityLogs = useMemo<RouteActivityLogEntry[]>(() => {
    if (activityLogs.length > 0) {
      return activityLogs;
    }

    const storeById = new Map<string, any>();
    stores.forEach((s: any) => {
      if (s?.id) storeById.set(String(s.id), s);
    });

    const entries: RouteActivityLogEntry[] = [];

    driverRoutes.forEach((plan) => {
      const dateKey = timestampToDateKey(plan.updatedAt || plan.createdAt);
      const stops = Array.isArray(plan.stops) ? plan.stops : [];
      stops.forEach((stop, idx) => {
        const st: any = storeById.get(String(stop.storeId));
        const coords = extractLatLngFromStore(st);
        const isPlanned = Boolean(st || stop.storeId);
        entries.push({
          id: `${plan.id}-${stop.storeId}-${idx}`,
          dateKey,
          username: plan.driverUsername || 'driver',
          role: 'driver',
          storeId: stop.storeId,
          storeCode: st?.code ? String(st.code) : undefined,
          storeName: st?.name ? String(st.name) : undefined,
          lat: coords.lat,
          lng: coords.lng,
          durationMinutes: 0,
          isOnPlannedRoute: isPlanned,
          status: stop.deliveryStatus || 'pending',
        });
      });
    });

    commNotes.forEach((note) => {
      const st: any = storeById.get(String(note.storeId));
      const coords = extractLatLngFromStore(st);
      entries.push({
        id: note.id,
        dateKey: note.dateKey || timestampToDateKey(note.createdAt),
        username: note.commercialistUsername || 'commercialist',
        role: 'commercialist',
        storeId: note.storeId,
        storeCode: st?.code ? String(st.code) : undefined,
        storeName: st?.name ? String(st.name) : undefined,
        lat: coords.lat,
        lng: coords.lng,
        durationMinutes: 0,
        isOnPlannedRoute: Boolean(st || note.storeId),
        status: note.noteText ? 'Забелешка' : 'Посетено',
      });
    });

    return entries;
  }, [activityLogs, stores, driverRoutes, commNotes]);

  const handleImportStores = (items: NewStoreInput[]) => {
    const now = Date.now();
    const records: StoreRecord[] = items.map((item, idx) => ({
      id: `${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      ...item,
    }));
    const nextStores = [...records, ...stores];
    setStores(nextStores);
    void pushState(nextStores, users, driverRoutes, commNotes, activityLogs);
  };

  const handleUpdateStore = (updated: StoreRecord) => {
    const nextStores = stores.map((s) => (s.id === updated.id ? updated : s));
    setStores(nextStores);
    void pushState(nextStores, users, driverRoutes, commNotes, activityLogs);
  };

  const handleDeleteStore = (storeId: string) => {
    const nextStores = stores.filter((s) => s.id !== storeId);
    setStores(nextStores);
    void pushState(nextStores, users, driverRoutes, commNotes, activityLogs);
  };

  const handleDeleteManyStores = (storeIds: string[]) => {
    const idSet = new Set(storeIds);
    const nextStores = stores.filter((s) => !idSet.has(s.id));
    setStores(nextStores);
    void pushState(nextStores, users, driverRoutes, commNotes, activityLogs);
  };

  const handleAddUser = (user: Omit<AppUser, 'id'>) => {
    const newUser: AppUser = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ...user,
    };
    const nextUsers = [newUser, ...users];
    setUsers(nextUsers);
    void pushState(stores, nextUsers, driverRoutes, commNotes, activityLogs);
  };

  const handleDeleteUser = (userId: string) => {
    const nextUsers = users.filter((u) => u.id !== userId);
    setUsers(nextUsers);
    void pushState(stores, nextUsers, driverRoutes, commNotes, activityLogs);
  };

  const handleSaveDriverRoute = (plan: DriverRoutePlan) => {
    const exists = driverRoutes.some((r) => r.id === plan.id);
    const nextRoutes = exists
      ? driverRoutes.map((r) => (r.id === plan.id ? plan : r))
      : [plan, ...driverRoutes];
    setDriverRoutes(nextRoutes);
    void pushState(stores, users, nextRoutes, commNotes, activityLogs);
  };

  const handleSaveCommNote = (
    storeId: string,
    commercialistUsername: string,
    noteText: string
  ) => {
    const today = getTodayDateKey();
    const trimmed = noteText.trim();
    const filtered = commNotes.filter(
      (n) => !(n.storeId === storeId && n.dateKey === today)
    );
    const nextNotes = trimmed
      ? [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            storeId,
            commercialistUsername,
            dateKey: today,
            noteText: trimmed,
            createdAt: Date.now(),
          },
          ...filtered,
        ]
      : filtered;
    setCommNotes(nextNotes);
    void pushState(stores, users, driverRoutes, nextNotes, activityLogs);
  };

  const handleUspesnaNajavaOdEkran = (sesija: SesijaKorisnik) => {
    setAktivnaFirmaId(sesija.firmaId || 'ag-sembol');

    if (sesija.uloga === 'admin') {
      setIsAdminLoggedIn(true);
      setActiveUser(null);
      void pullLatestFromCloud(false);
      return;
    }

    const podrzanaUloga: UserRole =
      sesija.uloga === 'vozac'
        ? 'driver'
        : sesija.uloga === 'magacin'
          ? 'warehouse'
          : sesija.uloga === 'supervizor'
            ? 'supervizor'
            : sesija.uloga === 'administracija'
              ? 'administracija'
              : 'commercialist';

    setIsAdminLoggedIn(false);
    setActiveUser({
      id: sesija.id,
      username: sesija.korisnickoIme,
      password: '',
      role: podrzanaUloga,
      name: sesija.ime,
    });
    void pullLatestFromCloud(false);
  };

  const handleLogoutAll = () => {
    setIsAdminLoggedIn(false);
    setActiveUser(null);
    setAdminTab('manage');
    setShowAdminPassModal(false);
  };

  const renderForcedUpdateModal = () => {
    if (!updateRequiredBanner || isAdminLoggedIn) return null;
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border-2 border-amber-400 max-w-md w-full p-6 text-center space-y-4 shadow-2xl">
          <div className="text-lg font-extrabold text-slate-900">
            Достапна е нова верзија (Update)
          </div>
          <p className="text-sm text-slate-600">
            Администраторот објави нови измени. Кликнете на копчето подолу за
            освежување пред да продолжите со работа.
          </p>
          <button
            type="button"
            onClick={() => void handleApplyForcedUpdate()}
            className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold shadow-sm"
          >
            Ажурирај апликација сега (Update)
          </button>
        </div>
      </div>
    );
  };

  const renderAdminPasswordModal = () => {
    if (!showAdminPassModal || !isAdminLoggedIn) return null;
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        onClick={() => setShowAdminPassModal(false)}
      >
        <form
          onSubmit={(e) => void handleSaveNewAdminPassword(e)}
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl"
        >
          <div className="text-base font-extrabold text-slate-900">
            Промена на админ лозинка
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Нова лозинка (минимум 4 знаци)
              </label>
              <input
                type="password"
                autoFocus
                value={newAdminPassInput}
                onChange={(e) => setNewAdminPassInput(e.target.value)}
                placeholder="Внесете нова лозинка..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Потврди нова лозинка
              </label>
              <input
                type="password"
                value={confirmAdminPassInput}
                onChange={(e) => setConfirmAdminPassInput(e.target.value)}
                placeholder="Повторете ја новата лозинка..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowAdminPassModal(false);
                setNewAdminPassInput('');
                setConfirmAdminPassInput('');
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
            >
              Откажи
            </button>
            <button
              type="submit"
              disabled={isSyncing}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold"
            >
              Зачувај лозинка
            </button>
          </div>
        </form>
      </div>
    );
  };

  const renderToast = () =>
    toast ? (
      <div
        className={`rounded-xl px-4 py-3 text-sm font-medium border ${
          toast.type === 'success'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}
      >
        {toast.text}
      </div>
    ) : null;

  if (!isAdminLoggedIn && activeUser && activeUser.role === 'supervizor') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        {renderForcedUpdateModal()}
        <div className="max-w-6xl mx-auto space-y-4">
          <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg md:text-xl font-bold text-slate-900">
                Аг Сембол — Супервизор (Само извештаи)
              </h1>
              <p className="text-xs text-slate-500">
                Корисник: {activeUser.name || activeUser.username}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {SUPERVIZOR_GLAVNO_MENI.filter((m) => m.id === 'izvestai').map(
                (stavka) => (
                  <span
                    key={stavka.id}
                    className="px-3 py-1.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold"
                  >
                    {stavka.naslov}
                  </span>
                )
              )}
              <button
                type="button"
                onClick={handleLogoutAll}
                className="px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
              >
                Одјави се
              </button>
            </div>
          </header>
          <AdminRouteReports
            stores={stores}
            activityLogs={combinedActivityLogs}
            users={users}
          />
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn && activeUser && activeUser.role === 'administracija') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        {renderForcedUpdateModal()}
        <div className="max-w-5xl mx-auto space-y-4">
          <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg md:text-xl font-bold text-slate-900">
                Аг Сембол — Администрација
              </h1>
              <p className="text-xs text-slate-500">
                Корисник: {activeUser.name || activeUser.username}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogoutAll}
              className="px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
            >
              Одјави се
            </button>
          </header>
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-extrabold text-slate-800">
              Достапни опции за администрација
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ADMINISTRACIJA_GLAVNO_MENI.filter(
                (stavka) => stavka.id !== 'odjava'
              ).map((stavka) => (
                <div
                  key={stavka.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700"
                >
                  {stavka.naslov}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn && activeUser && activeUser.role === 'driver') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        {renderForcedUpdateModal()}
        <div className="max-w-5xl mx-auto space-y-4">
          {renderToast()}
          <DriverWorkspace
            user={activeUser}
            stores={stores}
            driverRoutes={driverRoutes}
            commNotes={commNotes}
            isSyncing={isSyncing}
            onSaveRoute={handleSaveDriverRoute}
            onRecordActivity={handleRecordActivityLog}
            onRefresh={() => void pullLatestFromCloud(true)}
            onLogout={handleLogoutAll}
            onNotify={notify}
          />
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn && activeUser && activeUser.role === 'commercialist') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        {renderForcedUpdateModal()}
        <div className="max-w-5xl mx-auto space-y-4">
          {renderToast()}
          <CommercialistWorkspace
            user={activeUser}
            stores={stores}
            commNotes={commNotes}
            isSyncing={isSyncing}
            onSaveCommNote={handleSaveCommNote}
            onUpdateStore={handleUpdateStore}
            onRecordActivity={handleRecordActivityLog}
            onRefresh={() => void pullLatestFromCloud(true)}
            onLogout={handleLogoutAll}
            onNotify={notify}
          />
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn && activeUser && activeUser.role === 'warehouse') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        {renderForcedUpdateModal()}
        <div className="max-w-5xl mx-auto space-y-4">
          {renderToast()}
          <WarehouseWorkspace
            user={activeUser}
            stores={stores}
            driverRoutes={driverRoutes}
            isSyncing={isSyncing}
            onUpdateRoute={handleSaveDriverRoute}
            onRefresh={() => void pullLatestFromCloud(true)}
            onLogout={handleLogoutAll}
            onNotify={notify}
          />
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-4">
        {renderForcedUpdateModal()}
        <div className="max-w-md mx-auto space-y-4">
          <LoginEkran priUspesnaNajava={handleUspesnaNajavaOdEkran} />
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between text-xs text-slate-600">
            <span>Синхронизација со база:</span>
            <button
              type="button"
              onClick={() => void pullLatestFromCloud(true)}
              disabled={isSyncing}
              className="font-semibold text-emerald-700 hover:underline disabled:opacity-60"
            >
              {isSyncing ? 'Се освежува...' : 'Освежи податоци'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 p-4 md:p-6">
      {renderAdminPasswordModal()}
      <div className="max-w-6xl mx-auto space-y-4">
        <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg md:text-xl font-bold text-slate-900">
              Аг Сембол — Дистрибуција и Рути
            </h1>
            <p className="text-xs text-slate-500">
              Административен панел за дуќани, корисници, рути и извештаи
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdminPassModal(true)}
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
            >
              Смени админ лозинка
            </button>
            <button
              type="button"
              onClick={() => void handleBroadcastForceUpdate()}
              disabled={isSyncing}
              className="px-3 py-1.5 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-extrabold disabled:opacity-60"
            >
              Барај Update за сите
            </button>
            <button
              type="button"
              onClick={() => void pullLatestFromCloud(true)}
              disabled={isSyncing}
              className="px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold disabled:opacity-60"
            >
              {isSyncing ? 'Синхронизира...' : 'Освежи од линк'}
            </button>
            <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-blue-50 text-blue-700">
              Вкупно дуќани: {stores.length}
            </span>
          </div>
        </header>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAdminTab('manage')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                adminTab === 'manage'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              Дуќани и корисници
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('reports')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                adminTab === 'reports'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              Извештаи
            </button>
          </div>

          <button
            type="button"
            onClick={handleLogoutAll}
            className="px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
          >
            Одјави се
          </button>
        </div>

        {renderToast()}

        {adminTab === 'reports' ? (
          <AdminRouteReports
            stores={stores}
            activityLogs={combinedActivityLogs}
            users={users}
          />
        ) : (
          <StoresPanel
            stores={stores}
            users={users}
            onImportStores={handleImportStores}
            onUpdateStore={handleUpdateStore}
            onDeleteStore={handleDeleteStore}
            onDeleteManyStores={handleDeleteManyStores}
            onAddUser={handleAddUser}
            onDeleteUser={handleDeleteUser}
            onLogout={handleLogoutAll}
            onNotify={notify}
          />
        )}
      </div>
    </div>
  );
}
