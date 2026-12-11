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
  saveToCloud,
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

      if (overrideAdminPass !== undefined && overrideAdminPass.trim()) {
        persistLocalAdminPassword(overrideAdminPass.trim());
      }
      if (!imaKonfiguriranOblakLink()) return;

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
    [notify, requiredUpdateToken, aktivnaFirmaId]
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
    [stores, users, driverRoutes, commNotes, aktivnaFirmaId]
  );

  useEffect(() => {
    if (!imaKonfiguriranOblakLink() || activityLogs.length === 0) return;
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

  if (!isAdminLoggedIn && activeUser?.role === 'supervizor') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        <ForcedUpdateModal
          prikazan={updateRequiredBanner}
          onApply={handleApplyForcedUpdate}
        />
        <SupervizorEkran
          user={activeUser}
          stores={stores}
          activityLogs={combinedActivityLogs}
          users={users}
          onLogout={handleLogoutAll}
        />
      </div>
    );
  }

  if (!isAdminLoggedIn && activeUser?.role === 'administracija') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        <ForcedUpdateModal
          prikazan={updateRequiredBanner}
          onApply={handleApplyForcedUpdate}
        />
        <div className="max-w-6xl mx-auto space-y-4">
          {renderToast()}
          <AdministracijaEkran
            user={activeUser}
            stores={stores}
            users={users}
            driverRoutes={driverRoutes}
            commNotes={commNotes}
            isSyncing={isSyncing}
            onImportStores={handleImportStores}
            onUpdateStore={handleUpdateStore}
            onDeleteStore={handleDeleteStore}
            onDeleteManyStores={handleDeleteManyStores}
            onAddUser={handleAddUser}
            onDeleteUser={handleDeleteUser}
            onSaveCommNote={handleSaveCommNote}
            onSaveDriverRoute={handleSaveDriverRoute}
            onRecordActivity={handleRecordActivityLog}
            onRefresh={() => void pullLatestFromCloud(true)}
            onLogout={handleLogoutAll}
            onNotify={notify}
          />
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn && activeUser?.role === 'driver') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        <ForcedUpdateModal
          prikazan={updateRequiredBanner}
          onApply={handleApplyForcedUpdate}
        />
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

  if (!isAdminLoggedIn && activeUser?.role === 'commercialist') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        <ForcedUpdateModal
          prikazan={updateRequiredBanner}
          onApply={handleApplyForcedUpdate}
        />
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

  if (!isAdminLoggedIn && activeUser?.role === 'warehouse') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        <ForcedUpdateModal
          prikazan={updateRequiredBanner}
          onApply={handleApplyForcedUpdate}
        />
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
        <ForcedUpdateModal
          prikazan={updateRequiredBanner}
          onApply={handleApplyForcedUpdate}
        />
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
      <AdminPasswordModal
        prikazan={showAdminPassModal}
        isSyncing={isSyncing}
        onClose={() => setShowAdminPassModal(false)}
        onSave={handleSaveNewAdminPassword}
      />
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
