import React, { useState, useEffect, useCallback } from 'react';
import StoresPanel from './components/StoresPanel';
import type { StoreRecord, NewStoreInput } from './types/store';

const STORAGE_KEY = 'ag_sembol_stores_v1';
const USERS_STORAGE_KEY = 'ag_sembol_users_v1';

const CLOUD_BIN_URL = 'https://api.jsonbin.io/v3/b/6b15ee8575de94618d47ee94';
const CLOUD_API_KEY =
  '$2a$10$jlIK9yZdawY4WDSQfrCNuObjTS1KFq5zmNz.sZnVCjL.ZZLs97v2i';

export type AppUser = {
  id: string;
  name: string;
  role: 'commercialist' | 'driver';
  regionOrNote: string;
};

type RemotePayload = {
  stores: StoreRecord[];
  users: AppUser[];
  updatedAt?: number;
};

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

async function fetchFromCloud(): Promise<RemotePayload | null> {
  if (!CLOUD_BIN_URL) return null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (CLOUD_API_KEY) {
    headers['X-Access-Key'] = CLOUD_API_KEY;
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
    updatedAt: typeof record?.updatedAt === 'number' ? record.updatedAt : 0,
  };
}

async function saveToCloud(payload: RemotePayload): Promise<void> {
  if (!CLOUD_BIN_URL) return;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (CLOUD_API_KEY) {
    headers['X-Access-Key'] = CLOUD_API_KEY;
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
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(true);
  const [activeUser, setActiveUser] = useState<AppUser | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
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

  useEffect(() => {
    if (!selectedUserId && users.length > 0) {
      setSelectedUserId(users[0].id);
    }
  }, [users, selectedUserId]);

  const persistLocal = useCallback(
    (nextStores: StoreRecord[], nextUsers: AppUser[]) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextStores));
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(nextUsers));
      } catch {
        // игнорирај ако локалната меморија е полна
      }
    },
    []
  );

  const pushState = useCallback(
    async (nextStores: StoreRecord[], nextUsers: AppUser[]) => {
      persistLocal(nextStores, nextUsers);
      if (!CLOUD_BIN_URL) return;

      try {
        setIsSyncing(true);
        await saveToCloud({
          stores: nextStores,
          users: nextUsers,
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
    [persistLocal, notify]
  );

  const pullLatestFromCloud = useCallback(
    async (showMessage = false) => {
      if (!CLOUD_BIN_URL) {
        if (showMessage) {
          notify(
            'error',
            'Внеси CLOUD_BIN_URL во App.tsx за влечење преку линк.'
          );
        }
        return;
      }

      try {
        setIsSyncing(true);
        const remote = await fetchFromCloud();
        if (!remote) return;
        setStores(remote.stores);
        setUsers(remote.users);
        if (remote.users.length > 0) {
          setSelectedUserId((prev) => prev || remote.users[0].id);
        }
        persistLocal(remote.stores, remote.users);
        if (showMessage) {
          notify(
            'success',
            `Повлечени се ${remote.stores.length} дуќани од облак-линкот.`
          );
        }
      } catch {
        if (showMessage) {
          notify('error', 'Не може да се повлечат податоци од облак-линкот.');
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [persistLocal, notify]
  );

  useEffect(() => {
    pullLatestFromCloud(false);
  }, [pullLatestFromCloud]);

  const handleImportStores = (items: NewStoreInput[]) => {
    const now = Date.now();
    const records: StoreRecord[] = items.map((item, idx) => ({
      id: `${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      ...item,
    }));
    const nextStores = [...records, ...stores];
    setStores(nextStores);
    void pushState(nextStores, users);
  };

  const handleUpdateStore = (updated: StoreRecord) => {
    const nextStores = stores.map((s) => (s.id === updated.id ? updated : s));
    setStores(nextStores);
    void pushState(nextStores, users);
  };

  const handleDeleteStore = (storeId: string) => {
    const nextStores = stores.filter((s) => s.id !== storeId);
    setStores(nextStores);
    void pushState(nextStores, users);
  };

  const handleDeleteManyStores = (storeIds: string[]) => {
    const idSet = new Set(storeIds);
    const nextStores = stores.filter((s) => !idSet.has(s.id));
    setStores(nextStores);
    void pushState(nextStores, users);
  };

  const handleAddUser = (user: Omit<AppUser, 'id'>) => {
    const newUser: AppUser = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ...user,
    };
    const nextUsers = [newUser, ...users];
    setUsers(nextUsers);
    setSelectedUserId(newUser.id);
    void pushState(stores, nextUsers);
  };

  const handleDeleteUser = (userId: string) => {
    const nextUsers = users.filter((u) => u.id !== userId);
    setUsers(nextUsers);
    if (selectedUserId === userId) {
      setSelectedUserId(nextUsers[0]?.id ?? '');
    }
    void pushState(stores, nextUsers);
  };

  const handleLoginAsUser = () => {
    const found = users.find((u) => u.id === selectedUserId) ?? users[0];
    if (!found) return;
    setActiveUser(found);
    setIsAdminLoggedIn(false);
  };

  const handleLogoutAll = () => {
    setIsAdminLoggedIn(false);
    setActiveUser(null);
  };

  if (!isAdminLoggedIn && activeUser) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-4 md:p-6">
        <div className="max-w-5xl mx-auto space-y-4">
          <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg md:text-xl font-bold text-slate-900">
                Аг Сембол — Кориснички панел ({activeUser.name})
              </h1>
              <p className="text-xs text-slate-500">
                Улога:{' '}
                {activeUser.role === 'driver' ? 'Возач' : 'Комерцијалист'}
                {activeUser.regionOrNote ? ` • ${activeUser.regionOrNote}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void pullLatestFromCloud(true)}
                disabled={isSyncing}
                className="px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold disabled:opacity-60"
              >
                {isSyncing ? 'Синхронизира...' : 'Освежи од линк'}
              </button>
              <button
                type="button"
                onClick={handleLogoutAll}
                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold"
              >
                Одлогирај се
              </button>
            </div>
          </header>

          {toast && (
            <div
              className={`rounded-xl px-4 py-3 text-sm font-medium border ${
                toast.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {toast.text}
            </div>
          )}

          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Дуќани во базата ({stores.length})
            </h2>
            <p className="text-xs text-slate-500">
              Пријавени сте како <strong>{activeUser.name}</strong>.
            </p>
            <div className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto">
              {stores.map((store) => (
                <div
                  key={store.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {store.name}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        (Шифра: {store.code || '-'})
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">
                      Ден/Рута: {store.day || store.route || '-'} • Комерц.:{' '}
                      {store.commercialist || '-'} • Тел: {store.phone || '-'}
                    </div>
                    {store.adminNote && (
                      <div className="text-xs text-amber-700 mt-0.5">
                        Забелешка: {store.adminNote}
                      </div>
                    )}
                  </div>
                  {store.location && (
                    <a
                      href={store.location}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Отвори локација
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 max-w-md w-full space-y-5">
          <div className="text-center space-y-1">
            <h1 className="text-xl font-bold text-slate-900">
              Аг Сембол — Дистрибуција и Рути
            </h1>
            <p className="text-sm text-slate-600">
              Одберете корисник за најава или вратете се како Админ.
            </p>
          </div>

          <div className="space-y-2.5 border-t border-slate-100 pt-4">
            <label
              htmlFor="user-login-select"
              className="block text-xs font-semibold text-slate-700"
            >
              Најава како корисник (комерцијалист / возач)
            </label>

            {users.length > 0 ? (
              <>
                <select
                  id="user-login-select"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white text-slate-900"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} (
                      {u.role === 'driver' ? 'Возач' : 'Комерцијалист'})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleLoginAsUser}
                  className="w-full px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                >
                  Најави се како избран корисник
                </button>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                Нема внесени корисници. Најавете се како Админ за да додадете
                корисник.
              </p>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => {
                setActiveUser(null);
                setIsAdminLoggedIn(true);
              }}
              className="w-full px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold"
            >
              Најави се повторно како Админ
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-4">
        <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg md:text-xl font-bold text-slate-900">
              Аг Сембол — Дистрибуција и Рути
            </h1>
            <p className="text-xs text-slate-500">
              Административен панел за дуќани, корисници и рути за возачи
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void pullLatestFromCloud(true)}
              disabled={isSyncing}
              className="px-3 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold disabled:opacity-60"
            >
              {isSyncing ? 'Синхронизира...' : 'Освежи од линк'}
            </button>
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-blue-50 text-blue-700">
              Вкупно дуќани: {stores.length}
            </span>
          </div>
        </header>

        {toast && (
          <div
            className={`rounded-xl px-4 py-3 text-sm font-medium border ${
              toast.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {toast.text}
          </div>
        )}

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
      </div>
    </div>
  );
}
