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
import {
  povleciKorisniciIDukaniOdSupabase,
  zacuvajSiteDukaniVoSupabase,
  zacuvajSiteKorisniciVoSupabase,
} from './baza/sinhronizacijaKorisniciIDukani';
import {
  zacuvajBeleskiVoSupabase,
  zacuvajRutiVoSupabase,
} from './baza/rutiIBeleski';
import {
  extractLatLngFromStore,
  getRoleLabel,
  getTodayDateKey,
  timestampToDateKey,
  type AppUser,
  type CommercialistDeliveryNote,
  type DelayReasonType,
  type DriverRoutePlan,
  type DriverRouteStop,
  type RemotePayload,
  type UnloadedReasonType,
  type UserRole,
} from './aplikacija/vidoviIRuti';
import {
  DEFAULT_ADMIN_PASSWORD,
  getLocalUpdateToken,
  loadLocalActivityLogs,
  loadLocalAdminPassword,
  loadLocalCommNotes,
  loadLocalRoutes,
  loadLocalStores,
  loadLocalUsers,
  mergeActivityLogs,
  persistLocal,
  persistLocalAdminPassword,
  setLocalUpdateToken,
} from './aplikacija/lokalnaMemorija';
import {
  fetchFromCloud,
  imaKonfiguriranOblakLink,
} from './aplikacija/oblakKlient';
import {
  AdministracijaEkran,
  AdminPasswordModal,
  ForcedUpdateModal,
  SupervizorEkran,
} from './aplikacija/ulogiEkrani';

export { getRoleLabel, getTodayDateKey };
export type {
  AppUser,
  CommercialistDeliveryNote,
  DelayReasonType,
  DriverRoutePlan,
  DriverRouteStop,
  UnloadedReasonType,
  UserRole,
};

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

  const [showAdminPassModal, setShowAdminPassModal] = useState(false);
  const [requiredUpdateToken, setRequiredUpdateToken] = useState('');
  const [updateRequiredBanner, setUpdateRequiredBanner] = useState(false);

  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [adminTab, setAdminTab] = useState<'manage' | 'reports'>('manage');
  const [activeUser, setActiveUser] = useState<AppUser | null>(null);
  const [aktivnaFirmaId, setAktivnaFirmaId] = useState('ag-sembol');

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
    const imaRazlika = localToken !== cleanRemote;
    setUpdateRequiredBanner(imaRazlika);
    return imaRazlika;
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
      // игнорирај
    }
    window.location.reload();
  };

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
      void zacuvajRutiVoSupabase(nextRoutes, aktivnaFirmaId);
      void zacuvajBeleskiVoSupabase(nextCommNotes, aktivnaFirmaId);

      if (overrideUpdateToken !== undefined && overrideUpdateToken.trim()) {
        setRequiredUpdateToken(overrideUpdateToken.trim());
        setLocalUpdateToken(overrideUpdateToken.trim());
      }

      if (overrideAdminPass !== undefined && overrideAdminPass.trim()) {
        persistLocalAdminPassword(overrideAdminPass.trim());
      }
    },
    [aktivnaFirmaId]
  );

  const pullLatestFromCloud = useCallback(
    async (showMessage = false): Promise<RemotePayload | null> => {
      await sinhronizirajOfflineRed();
      const odSupabase = await povleciKorisniciIDukaniOdSupabase(
        aktivnaFirmaId
      );

      if (!imaKonfiguriranOblakLink()) {
        if (odSupabase.dukani?.length) setStores(odSupabase.dukani);
        if (odSupabase.korisnici?.length) setUsers(odSupabase.korisnici);
        if (showMessage) notify('success', 'Повлечени се податоци од Supabase.');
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
          persistLocalAdminPassword(remote.adminPassword);
        }

        const krajniStores = odSupabase.dukani?.length
          ? odSupabase.dukani
          : remote.stores;
        const krajniUsers = odSupabase.korisnici?.length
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
          notify('success', `Повлечени се ${krajniStores.length} дуќани.`);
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
    [activityLogs, notify, evaluateUpdateRequirement, aktivnaFirmaId]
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

  const handleSaveNewAdminPassword = async (
    novaLozinka: string,
    potvrda: string
  ): Promise<boolean> => {
    const cleanNew = novaLozinka.trim();
    if (cleanNew.length < 4) {
      notify('error', 'Новата лозинка мора да има барем 4 знаци.');
      return false;
    }
    if (cleanNew !== potvrda.trim()) {
      notify('error', 'Лозинките не се совпаѓаат.');
      return false;
    }
    persistLocalAdminPassword(cleanNew);
    setShowAdminPassModal(false);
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
    return true;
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
        const trimmed = updated.slice(0, 30000);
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
    [stores, users, driverRoutes, commNotes, aktivnaFirmaId]
  );

  useEffect(() => {
    if (activityLogs.length === 0) return;
    const timer = setTimeout(() => {
      void pushState(stores, users, driverRoutes, commNotes, activityLogs);
    }, 10000);
    return () => clearTimeout(timer);
  }, [activityLogs, stores, users, driverRoutes, commNotes, pushState]);

  const combinedActivityLogs = useMemo<RouteActivityLogEntry[]>(() => {
    if (activityLogs.length > 0) return activityLogs;
    const storeById = new Map<string, any>();
    stores.forEach((s: any) => {
      if (s?.id) storeById.set(String(s.id), s);
    });

    const entries: RouteActivityLogEntry[] = [];
    driverRoutes.forEach((plan) => {
      const dateKey = timestampToDateKey(plan.updatedAt || plan.createdAt);
      (Array.isArray(plan.stops) ? plan.stops : []).forEach((stop, idx) => {
        const st: any = storeById.get(String(stop.storeId));
        const coords = extractLatLngFromStore(st);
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
          isOnPlannedRoute: Boolean(st || stop.storeId),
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
