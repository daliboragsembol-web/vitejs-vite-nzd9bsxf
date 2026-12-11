import React, { useState, useMemo, useEffect } from 'react';
import {
  Store,
  FileSpreadsheet,
  Search,
  Trash2,
  Phone,
  Navigation,
  Save,
  ArrowLeft,
  Users,
  LogOut,
  Truck,
  AlertTriangle,
} from 'lucide-react';
import type { StoreRecord, NewStoreInput } from '../types/store';
import type { AppUser, UserRole } from '../App';
export type { StoreRecord, NewStoreInput };
import StoreCsvImport from './StoreCsvImport';

type AdminScreen = 'menu' | 'stores' | 'import' | 'users' | 'driver';

interface StoresPanelProps {
  stores: StoreRecord[];
  users: AppUser[];
  initialScreen?: AdminScreen;
  hideUserManagement?: boolean;
  onImportStores: (items: NewStoreInput[]) => void;
  onUpdateStore: (updated: StoreRecord) => void;
  onDeleteStore: (storeId: string) => void;
  onDeleteManyStores: (storeIds: string[]) => void;
  onAddUser: (user: Omit<AppUser, 'id'>) => void;
  onDeleteUser: (userId: string) => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function bezbedenStr(vrednost: unknown): string {
  return typeof vrednost === 'string' ? vrednost : vrednost == null ? '' : String(vrednost);
}

function getRoleLabel(role: UserRole): string {
  if (role === 'driver') return 'Шофер';
  if (role === 'warehouse') return 'Магацин';
  if (role === 'administracija') return 'Администрација';
  if (role === 'supervizor') return 'Топ-менаџмент';
  return 'Комерцијалист';
}

function buildMapsHref(location: string): string {
  const trimmed = bezbedenStr(location).trim();
  if (!trimmed) return '#';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return (
    'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent(trimmed)
  );
}

function cleanPhoneHref(phone: string): string {
  const cleaned = bezbedenStr(phone).replace(/[^\d+]/g, '');
  return cleaned ? 'tel:' + cleaned : '#';
}

function StoreRowCard({
  store,
  onSave,
  onDelete,
}: {
  store: StoreRecord;
  onSave: (updated: StoreRecord) => void;
  onDelete: (id: string) => void;
}) {
  const [draft, setDraft] = useState<StoreRecord>(store);

  useEffect(() => {
    setDraft(store);
  }, [store]);

  const draftName = bezbedenStr(draft.name);
  const draftCode = bezbedenStr(draft.code);
  const draftDay = bezbedenStr(draft.day);
  const draftRoute = bezbedenStr(draft.route);
  const draftCommercialist = bezbedenStr(draft.commercialist);
  const draftPhone = bezbedenStr(draft.phone);
  const draftLocation = bezbedenStr(draft.location);
  const draftAdminNote = bezbedenStr(draft.adminNote);

  return (
    <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold text-slate-900">
              {draftName || 'Без име'}
            </span>
            <span className="text-xs font-semibold text-slate-600">
              (Шифра: {draftCode || '—'})
            </span>
            {draftDay && (
              <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-800 text-xs font-semibold">
                {draftDay}
              </span>
            )}
            {draftRoute && (
              <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-xs font-semibold">
                Рута: {draftRoute}
              </span>
            )}
            {draftCommercialist && (
              <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 text-xs font-semibold">
                Комерц.: {draftCommercialist}
              </span>
            )}
          </div>

          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
            {draftPhone && (
              <a
                href={cleanPhoneHref(draftPhone)}
                className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
              >
                <Phone className="w-3.5 h-3.5" />
                {draftPhone}
              </a>
            )}
            {draftLocation && (
              <a
                href={buildMapsHref(draftLocation)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline"
              >
                <Navigation className="w-3.5 h-3.5" />
                {draftLocation}
              </a>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSave(draft)}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5" />
            Зачувај измени
          </button>
          <button
            type="button"
            onClick={() => onDelete(store.id)}
            className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Избриши
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-1">
        <input
          type="text"
          value={draftName}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="Име на дуќан"
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
        />
        <input
          type="text"
          value={draftPhone}
          onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
          placeholder="Телефон"
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
        />
        <input
          type="text"
          value={draftLocation}
          onChange={(e) => setDraft({ ...draft, location: e.target.value })}
          placeholder="Локација / Мапа линк"
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
        />
        <input
          type="text"
          value={draftDay}
          onChange={(e) => setDraft({ ...draft, day: e.target.value })}
          placeholder="Ден"
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
        />
      </div>

      <div className="bg-amber-50/90 border border-amber-200 rounded-lg p-2.5 space-y-1.5">
        <label className="block text-xs font-bold text-amber-950">
          Забелешка (се чита и при составување рута за возач)
        </label>
        <input
          type="text"
          value={draftAdminNote}
          onChange={(e) => setDraft({ ...draft, adminNote: e.target.value })}
          placeholder="Додади или измени забелешка за дуќанот / возачот..."
          className="w-full rounded-lg border border-amber-300 px-3 py-1.5 text-xs bg-white text-slate-900"
        />
      </div>
    </div>
  );
}

export default function StoresPanel({
  stores,
  users,
  initialScreen = 'menu',
  hideUserManagement = false,
  onImportStores,
  onUpdateStore,
  onDeleteStore,
  onDeleteManyStores,
  onAddUser,
  onDeleteUser,
  onLogout,
  onNotify,
}: StoresPanelProps) {
  const [screen, setScreen] = useState<AdminScreen>(initialScreen);

  useEffect(() => {
    setScreen(initialScreen);
  }, [initialScreen]);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterDay, setFilterDay] = useState('ALL');
  const [filterRoute, setFilterRoute] = useState('ALL');
  const [filterComm, setFilterComm] = useState('ALL');

  const [bulkRoute, setBulkRoute] = useState('');
  const [bulkDay, setBulkDay] = useState('');

  const [userUsername, setUserUsername] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userRole, setUserRole] = useState<UserRole>('driver');

  const [driverRoute, setDriverRoute] = useState('ALL');
  const [driverDay, setDriverDay] = useState('ALL');
  const [onlyWithNotes, setOnlyWithNotes] = useState(false);

  const uniqueDays = useMemo(
    () =>
      Array.from(
        new Set(
          stores.map((s) => bezbedenStr(s.day).trim()).filter(Boolean)
        )
      ),
    [stores]
  );

  const uniqueRoutes = useMemo(
    () =>
      Array.from(
        new Set(
          stores.map((s) => bezbedenStr(s.route).trim()).filter(Boolean)
        )
      ),
    [stores]
  );

  const uniqueComms = useMemo(
    () =>
      Array.from(
        new Set(
          stores
            .map((s) => bezbedenStr(s.commercialist).trim())
            .filter(Boolean)
        )
      ),
    [stores]
  );

  const filteredStores = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stores.filter((s) => {
      const sDay = bezbedenStr(s.day);
      const sRoute = bezbedenStr(s.route);
      const sComm = bezbedenStr(s.commercialist);
      if (filterDay !== 'ALL' && sDay !== filterDay) return false;
      if (filterRoute !== 'ALL' && sRoute !== filterRoute) return false;
      if (filterComm !== 'ALL' && sComm !== filterComm) return false;
      if (!q) return true;
      return (
        bezbedenStr(s.name).toLowerCase().includes(q) ||
        bezbedenStr(s.code).toLowerCase().includes(q) ||
        sComm.toLowerCase().includes(q) ||
        sDay.toLowerCase().includes(q) ||
        sRoute.toLowerCase().includes(q) ||
        bezbedenStr(s.location).toLowerCase().includes(q) ||
        bezbedenStr(s.adminNote).toLowerCase().includes(q)
      );
    });
  }, [stores, searchQuery, filterDay, filterRoute, filterComm]);

  const driverRouteStores = useMemo(() => {
    return stores.filter((s) => {
      if (driverRoute !== 'ALL' && bezbedenStr(s.route) !== driverRoute)
        return false;
      if (driverDay !== 'ALL' && bezbedenStr(s.day) !== driverDay) return false;
      if (onlyWithNotes && !bezbedenStr(s.adminNote).trim()) return false;
      return true;
    });
  }, [stores, driverRoute, driverDay, onlyWithNotes]);

  const handleSaveStore = (updated: StoreRecord) => {
    onUpdateStore(updated);
    onNotify(
      'success',
      `Зачувани измени за ${bezbedenStr(updated.name) || bezbedenStr(updated.code) || 'дуќанот'}.`
    );
  };

  const handleDeleteByRoute = () => {
    if (!bulkRoute) {
      onNotify('error', 'Одбери рута за бришење.');
      return;
    }
    const targets = stores.filter((s) => bezbedenStr(s.route) === bulkRoute);
    if (!targets.length) {
      onNotify('error', 'Нема дуќани за избраната рута.');
      return;
    }
    if (
      !window.confirm(
        `Дали си сигурен дека сакаш да ги избришеш сите ${targets.length} дуќани од рута „${bulkRoute}“?`
      )
    ) {
      return;
    }
    onDeleteManyStores(targets.map((s) => s.id));
    setBulkRoute('');
    onNotify('success', `Избришани се ${targets.length} дуќани по рута.`);
  };

  const handleDeleteByDay = () => {
    if (!bulkDay) {
      onNotify('error', 'Одбери ден за бришење.');
      return;
    }
    const targets = stores.filter((s) => bezbedenStr(s.day) === bulkDay);
    if (!targets.length) {
      onNotify('error', 'Нема дуќани за избраниот ден.');
      return;
    }
    if (
      !window.confirm(
        `Дали си сигурен дека сакаш да ги избришеш сите ${targets.length} дуќани за ден „${bulkDay}“?`
      )
    ) {
      return;
    }
    onDeleteManyStores(targets.map((s) => s.id));
    setBulkDay('');
    onNotify('success', `Избришани се ${targets.length} дуќани по ден.`);
  };

  const handleDeleteAll = () => {
    if (!stores.length) {
      onNotify('error', 'Базата на дуќани е веќе празна.');
      return;
    }
    if (
      !window.confirm(
        `ВНИМАНИЕ: Дали сакаш да ги избришеш АПСОЛУТНО СИТЕ ${stores.length} дуќани?`
      )
    ) {
      return;
    }
    onDeleteManyStores(stores.map((s) => s.id));
    onNotify('success', 'Сите дуќани се избришани.');
  };

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUsername = userUsername.trim();
    const trimmedPassword = userPassword.trim();

    if (!trimmedUsername) {
      onNotify('error', 'Внеси корисничко име (user).');
      return;
    }
    if (!trimmedPassword) {
      onNotify('error', 'Внеси лозинка (pass).');
      return;
    }

    onAddUser({
      username: trimmedUsername,
      password: trimmedPassword,
      role: userRole,
    });
    setUserUsername('');
    setUserPassword('');
    onNotify(
      'success',
      `Креиран е корисник: ${trimmedUsername} (${getRoleLabel(userRole)}).`
    );
  };

  const renderBackButton = () => (
    <button
      type="button"
      onClick={() => setScreen('menu')}
      className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold inline-flex items-center gap-1.5"
    >
      <ArrowLeft className="w-4 h-4" />
      Назад во главно мени
    </button>
  );

  if (screen === 'menu') {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base md:text-lg font-bold text-slate-900">
              {hideUserManagement ? 'База клиенти' : 'Главно мени — Админ'}
            </h2>
            <p className="text-xs text-slate-500">
              Одбери секција за работа со дуќани, корисници или рута за возач
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            Одлогирање
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setScreen('stores')}
            className="text-left p-4 rounded-2xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition space-y-1.5"
          >
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div className="font-bold text-sm text-slate-900">
              База на дуќани преглед
            </div>
            <div className="text-xs text-slate-500">
              Преглед, забелешки, измени и бришење ({stores.length})
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('import')}
            className="text-left p-4 rounded-2xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 transition space-y-1.5"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="font-bold text-sm text-slate-900">
              Внесување дуќани
            </div>
            <div className="text-xs text-slate-500">
              Внес на еден или повеќе дуќани со копирање од Excel / CSV
            </div>
          </button>

          {!hideUserManagement && (
            <button
              type="button"
              onClick={() => setScreen('users')}
              className="text-left p-4 rounded-2xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 transition space-y-1.5"
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <div className="font-bold text-sm text-slate-900">
                Внесување корисници
              </div>
              <div className="text-xs text-slate-500">
                Шофери, комерцијалисти, магацин, администрација и топ-менаџмент ({users.length})
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => setScreen('driver')}
            className="text-left p-4 rounded-2xl border border-amber-300 bg-amber-50/50 hover:bg-amber-50 transition space-y-1.5"
          >
            <div className="w-9 h-9 rounded-xl bg-amber-200/80 text-amber-950 flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div className="font-bold text-sm text-slate-900">
              Рута за возач (забелешки)
            </div>
            <div className="text-xs text-slate-600">
              Составување рута со истакнати забелешки за возачот
            </div>
          </button>
        </div>
      </div>
    );
  }

  if (screen === 'import') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {renderBackButton()}
          <button
            type="button"
            onClick={() => setScreen('stores')}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
          >
            Оди во База на дуќани ({stores.length})
          </button>
        </div>

        <StoreCsvImport
          onImportStores={(items) => {
            onImportStores(items);
            setScreen('stores');
          }}
        />
      </div>
    );
  }

  if (screen === 'users' && !hideUserManagement) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          {renderBackButton()}
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900">
            Креирање корисници (Шофер / Комерцијалист / Магацин / Администрација / Топ-менаџмент)
          </h3>

          <form
            onSubmit={handleCreateUser}
            className="grid grid-cols-1 md:grid-cols-4 gap-3"
          >
            <input
              type="text"
              value={userUsername}
              onChange={(e) => setUserUsername(e.target.value)}
              placeholder="Корисничко име (user)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-slate-50"
            />
            <input
              type="text"
              value={userPassword}
              onChange={(e) => setUserPassword(e.target.value)}
              placeholder="Лозинка (pass)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-slate-50"
            />
            <select
              value={userRole}
              onChange={(e) => setUserRole(e.target.value as UserRole)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-slate-50"
            >
              <option value="driver">Шофер</option>
              <option value="commercialist">Комерцијалист</option>
              <option value="warehouse">Магацин</option>
              <option value="administracija">Администрација</option>
              <option value="supervizor">Топ-менаџмент</option>
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold"
            >
              Креирај корисник
            </button>
          </form>

          {users.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              Нема креирани корисници.
            </p>
          ) : (
            <div className="space-y-2">
              {users.map((u) => {
                const displayUser = u.username || u.name || 'Корисник';
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 rounded-xl px-4 py-2.5 bg-slate-50/70 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {displayUser}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-xs font-semibold">
                        {getRoleLabel(u.role)}
                      </span>
                      {u.password && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-xs font-semibold">
                          pass: {u.password}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteUser(u.id)}
                      className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold"
                    >
                      Избриши
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (screen === 'driver') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {renderBackButton()}
          <button
            type="button"
            onClick={() => setScreen('stores')}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold"
          >
            Уреди забелешки во База на дуќани
          </button>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Составување рута за возач ({driverRouteStores.length} дуќани)
              </h3>
              <p className="text-xs text-slate-500">
                Забелешките се истакнати за возачот да ги прочита пред истовар
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={driverRoute}
                onChange={(e) => setDriverRoute(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-slate-50"
              >
                <option value="ALL">Сите рути</option>
                {uniqueRoutes.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>

              <select
                value={driverDay}
                onChange={(e) => setDriverDay(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-slate-50"
              >
                <option value="ALL">Сите денови</option>
                {uniqueDays.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyWithNotes}
                  onChange={(e) => setOnlyWithNotes(e.target.checked)}
                />
                Само со забелешка
              </label>
            </div>
          </div>

          {driverRouteStores.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Нема дуќани за избраната рута/филтер.
            </p>
          ) : (
            <div className="space-y-2.5">
              {driverRouteStores.map((s, index) => {
                const sNote = bezbedenStr(s.adminNote);
                return (
                  <div
                    key={s.id}
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      sNote.trim()
                        ? 'border-amber-300 bg-amber-50/80'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-bold inline-flex items-center justify-center">
                          {index + 1}
                        </span>
                        <span className="font-bold text-slate-900">
                          {bezbedenStr(s.name) || 'Без име'}
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          (Шифра: {bezbedenStr(s.code) || '—'})
                        </span>
                        {bezbedenStr(s.route) && (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-xs font-semibold">
                            {bezbedenStr(s.route)}
                          </span>
                        )}
                        {bezbedenStr(s.day) && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-800 text-xs font-semibold">
                            {bezbedenStr(s.day)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs">
                        {bezbedenStr(s.phone) && (
                          <a
                            href={cleanPhoneHref(bezbedenStr(s.phone))}
                            className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            {bezbedenStr(s.phone)}
                          </a>
                        )}
                        {bezbedenStr(s.location) && (
                          <a
                            href={buildMapsHref(bezbedenStr(s.location))}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            Навигација
                          </a>
                        )}
                      </div>
                    </div>

                    {sNote.trim() ? (
                      <div className="rounded-lg bg-amber-100/90 border border-amber-300 px-3 py-2 text-xs text-amber-950 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                        <div>
                          <strong>Забелешка за возач:</strong> {sNote}
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400">
                        Нема внесена забелешка за овој дуќан.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {renderBackButton()}
        <button
          type="button"
          onClick={() => setScreen('import')}
          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
        >
          + Внеси дуќани (Excel / CSV)
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4">
        <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkRoute}
              onChange={(e) => setBulkRoute(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white"
            >
              <option value="">Избери рута за бришење...</option>
              {uniqueRoutes.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleDeleteByRoute}
              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
            >
              Избриши по рута
            </button>

            <select
              value={bulkDay}
              onChange={(e) => setBulkDay(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white"
            >
              <option value="">Избери ден за бришење...</option>
              {uniqueDays.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleDeleteByDay}
              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
            >
              Избриши по ден
            </button>
          </div>

          <button
            type="button"
            onClick={handleDeleteAll}
            className="px-3 py-1.5 rounded-lg bg-rose-900 hover:bg-rose-950 text-white text-xs font-bold flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Избриши ги сите
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold">
            База на дуќани ({filteredStores.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Барај име, шифра, рута, белешка..."
                className="rounded-xl border border-slate-300 pl-9 pr-3 py-1.5 text-sm bg-slate-50"
              />
            </div>

            <select
              value={filterRoute}
              onChange={(e) => setFilterRoute(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-slate-50"
            >
              <option value="ALL">Сите рути</option>
              {uniqueRoutes.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              value={filterDay}
              onChange={(e) => setFilterDay(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-slate-50"
            >
              <option value="ALL">Сите денови</option>
              {uniqueDays.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={filterComm}
              onChange={(e) => setFilterComm(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-slate-50"
            >
              <option value="ALL">Сите комерцијалисти</option>
              {uniqueComms.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredStores.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            Нема внесени дуќани за избраниот филтер.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredStores.map((store) => (
              <StoreRowCard
                key={store.id}
                store={store}
                onSave={handleSaveStore}
                onDelete={onDeleteStore}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
