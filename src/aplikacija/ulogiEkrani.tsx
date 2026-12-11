import React, { useState } from 'react';
import AdminRouteReports, {
  type RouteActivityLogEntry,
} from '../components/AdminRouteReports';
import StoresPanel from '../components/StoresPanel';
import CommercialistWorkspace from '../components/CommercialistWorkspace';
import DriverWorkspace from '../components/DriverWorkspace';
import type { NewStoreInput, StoreRecord } from '../types/store';
import { SUPERVIZOR_GLAVNO_MENI } from '../supervizor/supervizorGlavnoMeni';
import type {
  AppUser,
  CommercialistDeliveryNote,
  DriverRoutePlan,
} from './vidoviIRuti';

type AdminSekcija = 'menu' | 'klienti' | 'ruta_komercijalist' | 'ruta_sofer';

export const ForcedUpdateModal: React.FC<{
  prikazan: boolean;
  onApply: () => Promise<void>;
}> = ({ prikazan, onApply }) => {
  if (!prikazan) return null;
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
          onClick={() => void onApply()}
          className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold shadow-sm"
        >
          Ажурирај апликација сега (Update)
        </button>
      </div>
    </div>
  );
};

export const AdminPasswordModal: React.FC<{
  prikazan: boolean;
  isSyncing: boolean;
  onClose: () => void;
  onSave: (novaLozinka: string, potvrda: string) => Promise<boolean>;
}> = ({ prikazan, isSyncing, onClose, onSave }) => {
  const [novaLozinka, setNovaLozinka] = useState('');
  const [potvrda, setPotvrda] = useState('');

  if (!prikazan) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const uspesno = await onSave(novaLozinka, potvrda);
    if (uspesno) {
      setNovaLozinka('');
      setPotvrda('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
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
              value={novaLozinka}
              onChange={(e) => setNovaLozinka(e.target.value)}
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
              value={potvrda}
              onChange={(e) => setPotvrda(e.target.value)}
              placeholder="Повторете ја новата лозинка..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setNovaLozinka('');
              setPotvrda('');
              onClose();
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

export const SupervizorEkran: React.FC<{
  user: AppUser;
  stores: StoreRecord[];
  activityLogs: RouteActivityLogEntry[];
  users: AppUser[];
  onLogout: () => void;
}> = ({ user, stores, activityLogs, users, onLogout }) => (
  <div className="max-w-6xl mx-auto space-y-4">
    <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-lg md:text-xl font-bold text-slate-900">
          Аг Сембол — Топ-менаџмент (Само извештаи)
        </h1>
        <p className="text-xs text-slate-500">
          Корисник: {user.name || user.username}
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
          onClick={onLogout}
          className="px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
        >
          Одјави се
        </button>
      </div>
    </header>
    <AdminRouteReports
      stores={stores}
      activityLogs={activityLogs}
      users={users}
    />
  </div>
);

interface AdministracijaEkranProps {
  user: AppUser;
  stores: StoreRecord[];
  users: AppUser[];
  driverRoutes: DriverRoutePlan[];
  commNotes: CommercialistDeliveryNote[];
  isSyncing: boolean;
  onImportStores: (items: NewStoreInput[]) => void;
  onUpdateStore: (updated: StoreRecord) => void;
  onDeleteStore: (storeId: string) => void;
  onDeleteManyStores: (storeIds: string[]) => void;
  onAddUser: (user: Omit<AppUser, 'id'>) => void;
  onDeleteUser: (userId: string) => void;
  onSaveCommNote: (
    storeId: string,
    commercialistUsername: string,
    noteText: string
  ) => void;
  onSaveDriverRoute: (plan: DriverRoutePlan) => void;
  onRecordActivity?: (entry: any) => void;
  onRefresh: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const AdministracijaEkran: React.FC<AdministracijaEkranProps> = ({
  user,
  stores,
  users,
  driverRoutes,
  commNotes,
  isSyncing,
  onImportStores,
  onUpdateStore,
  onDeleteStore,
  onDeleteManyStores,
  onAddUser,
  onDeleteUser,
  onSaveCommNote,
  onSaveDriverRoute,
  onRecordActivity,
  onRefresh,
  onLogout,
  onNotify,
}) => {
  const [sekcija, setSekcija] = useState<AdminSekcija>('menu');

  const header = (naslov: string, pokaziNazad: boolean) => (
    <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-lg md:text-xl font-bold text-slate-900">
          {naslov}
        </h1>
        <p className="text-xs text-slate-500">
          Корисник: {user.name || user.username}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {pokaziNazad && (
          <button
            type="button"
            onClick={() => setSekcija('menu')}
            className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Назад во мени
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
        >
          Одјави се
        </button>
      </div>
    </header>
  );

  if (sekcija === 'klienti') {
    return (
      <div className="max-w-6xl mx-auto space-y-4">
        {header('Аг Сембол — Администрација • 1. База клиенти', true)}
        <StoresPanel
          stores={stores}
          users={users}
          initialScreen="stores"
          hideUserManagement={true}
          onImportStores={onImportStores}
          onUpdateStore={onUpdateStore}
          onDeleteStore={onDeleteStore}
          onDeleteManyStores={onDeleteManyStores}
          onAddUser={onAddUser}
          onDeleteUser={onDeleteUser}
          onLogout={onLogout}
          onNotify={onNotify}
        />
      </div>
    );
  }

  if (sekcija === 'ruta_komercijalist') {
    return (
      <div className="max-w-6xl mx-auto space-y-4">
        {header(
          'Аг Сембол — Администрација • 2. Креирај рута за комерцијалист',
          true
        )}
        <CommercialistWorkspace
          user={user}
          stores={stores}
          commNotes={commNotes}
          isSyncing={isSyncing}
          initialScreen="create_select"
          onSaveCommNote={onSaveCommNote}
          onUpdateStore={onUpdateStore}
          onRecordActivity={onRecordActivity}
          onRefresh={onRefresh}
          onLogout={onLogout}
          onNotify={onNotify}
        />
      </div>
    );
  }

  if (sekcija === 'ruta_sofer') {
    return (
      <div className="max-w-6xl mx-auto space-y-4">
        {header(
          'Аг Сембол — Администрација • 3. Креирај рута за шофер',
          true
        )}
        <DriverWorkspace
          user={user}
          stores={stores}
          driverRoutes={driverRoutes}
          commNotes={commNotes}
          isSyncing={isSyncing}
          initialScreen="create"
          onSaveRoute={onSaveDriverRoute}
          onRecordActivity={onRecordActivity}
          onRefresh={onRefresh}
          onLogout={onLogout}
          onNotify={onNotify}
        />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {header('Аг Сембол — Администрација', false)}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
        <h2 className="text-sm font-extrabold text-slate-800">
          Главно мени — Администрација
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setSekcija('klienti')}
            className="text-left p-4 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 bg-slate-50 transition space-y-1"
          >
            <div className="text-sm font-extrabold text-slate-900">
              1. База клиенти
            </div>
            <div className="text-xs text-slate-500">
              Креирање, изменување, додавање и бришење дуќани
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSekcija('ruta_komercijalist')}
            className="text-left p-4 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 bg-slate-50 transition space-y-1"
          >
            <div className="text-sm font-extrabold text-slate-900">
              2. Креирај рута за комерцијалист
            </div>
            <div className="text-xs text-slate-500">
              Трајна промена на рута за комерцијалист
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSekcija('ruta_sofer')}
            className="text-left p-4 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 bg-slate-50 transition space-y-1"
          >
            <div className="text-sm font-extrabold text-slate-900">
              3. Креирај рута за шофер
            </div>
            <div className="text-xs text-slate-500">
              Креирање рута само за тековниот ден
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
