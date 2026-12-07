import React, { useState, useMemo } from 'react';
import {
  Plus,
  Edit3,
  Route,
  ArrowUp,
  ArrowDown,
  Trash2,
  Save,
  RefreshCw,
  LogOut,
  Phone,
  Navigation,
  MessageSquarePlus,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import type { AppUser, CommercialistDeliveryNote } from '../App';
import { getTodayDateKey } from '../App';

type CommScreen = 'menu' | 'create' | 'edit' | 'active';

interface CommercialistWorkspaceProps {
  user: AppUser;
  stores: StoreRecord[];
  commNotes: CommercialistDeliveryNote[];
  isSyncing: boolean;
  onSaveCommNote: (
    storeId: string,
    commercialistUsername: string,
    noteText: string
  ) => void;
  onRefresh: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function buildMapsHref(location: string): string {
  const trimmed = location.trim();
  if (!trimmed) return '#';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return (
    'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent(trimmed)
  );
}

function cleanPhoneHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? 'tel:' + cleaned : '#';
}

export default function CommercialistWorkspace({
  user,
  stores,
  commNotes,
  isSyncing,
  onSaveCommNote,
  onRefresh,
  onLogout,
  onNotify,
}: CommercialistWorkspaceProps) {
  const commKey = (user.username || user.name || 'commercialist').trim();
  const todayKey = getTodayDateKey();

  // Ги задржуваме дуќаните по редоследот како што се во базата / Excel
  const myOrderedStores = useMemo(() => {
    const mine = stores.filter(
      (s) =>
        !s.commercialist ||
        s.commercialist.trim().toLowerCase() === commKey.toLowerCase()
    );
    return mine.length > 0 ? mine : stores;
  }, [stores, commKey]);

  const [screen, setScreen] = useState<CommScreen>('menu');
  const [selectedRouteName, setSelectedRouteName] = useState<string>('ALL');

  // Локална дневна рута што комерцијалистот ја креира/менува и вози секој ден
  const [dailyRouteIds, setDailyRouteIds] = useState<string[]>(() =>
    myOrderedStores.map((s) => s.id)
  );
  const [storeToAddId, setStoreToAddId] = useState<string>('');

  // Дневни белешки по дуќан (само за денес)
  const todayNotesMap = useMemo(() => {
    const map = new Map<string, string>();
    commNotes.forEach((n) => {
      if (n.dateKey === todayKey && n.noteText.trim()) {
        map.set(n.storeId, n.noteText);
      }
    });
    return map;
  }, [commNotes, todayKey]);

  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  const uniqueRoutes = useMemo(
    () =>
      Array.from(
        new Set(myOrderedStores.map((s) => s.route.trim()).filter(Boolean))
      ),
    [myOrderedStores]
  );

  const storeById = useMemo(() => {
    const map = new Map<string, StoreRecord>();
    stores.forEach((s) => map.set(s.id, s));
    return map;
  }, [stores]);

  const activeRouteStores = useMemo(() => {
    const ordered = dailyRouteIds
      .map((id) => storeById.get(id))
      .filter((s): s is StoreRecord => Boolean(s));

    if (selectedRouteName === 'ALL') return ordered;
    return ordered.filter((s) => s.route.trim() === selectedRouteName);
  }, [dailyRouteIds, storeById, selectedRouteName]);

  const handleCreateFromExcelOrder = () => {
    const baseList =
      selectedRouteName === 'ALL'
        ? myOrderedStores
        : myOrderedStores.filter((s) => s.route.trim() === selectedRouteName);

    setDailyRouteIds(baseList.map((s) => s.id));
    onNotify(
      'success',
      `Креирана дневна рута (${baseList.length} дуќани) по редослед од Excel.`
    );
    setScreen('active');
  };

  const handleAddStoreToDaily = () => {
    if (!storeToAddId) {
      onNotify('error', 'Избери дуќан за додавање.');
      return;
    }
    if (dailyRouteIds.includes(storeToAddId)) {
      onNotify('error', 'Овој дуќан е веќе во рутата.');
      return;
    }
    setDailyRouteIds((prev) => [...prev, storeToAddId]);
    setStoreToAddId('');
    onNotify('success', 'Дуќанот е додаден во рутата.');
  };

  const moveDailyStop = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= dailyRouteIds.length) return;
    setDailyRouteIds((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeDailyStop = (storeId: string) => {
    setDailyRouteIds((prev) => prev.filter((id) => id !== storeId));
  };

  const getNoteValue = (storeId: string): string => {
    if (Object.prototype.hasOwnProperty.call(draftNotes, storeId)) {
      return draftNotes[storeId];
    }
    return todayNotesMap.get(storeId) || '';
  };

  const handleSaveSingleNote = (storeId: string) => {
    const val = getNoteValue(storeId);
    onSaveCommNote(storeId, commKey, val);
    onNotify(
      'success',
      val.trim()
        ? 'Дневната белешка за шоферот е зачувана (важи само за денес).'
        : 'Дневната белешка е избришана.'
    );
  };

  const renderHeader = (title: string, subtitle: string, showBack: boolean) => (
    <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 className="text-base md:text-lg font-bold text-slate-900">
          {title}
        </h1>
        <p className="text-xs text-slate-500">
          Комерцијалист: <strong>{commKey}</strong> • {subtitle}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isSyncing}
          className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
          />
          Освежи
        </button>
        {showBack && (
          <button
            type="button"
            onClick={() => setScreen('menu')}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Назад
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1"
        >
          <LogOut className="w-3.5 h-3.5" />
          Одлогирај се
        </button>
      </div>
    </header>
  );

  // ГЛАВНО МЕНИ — КОМЕРЦИЈАЛИСТ
  if (screen === 'menu') {
    return (
      <div className="space-y-4">
        {renderHeader(
          'Аг Сембол — Комерцијалист',
          'Рутите се подредени по редослед од Excel',
          false
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setScreen('create')}
            className="text-left p-5 rounded-2xl bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition space-y-2"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </div>
            <div className="text-base font-bold text-slate-900">
              Креирај рута
            </div>
            <div className="text-xs text-slate-500">
              Подготовка на рута по редоследот од Excel
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('edit')}
            className="text-left p-5 rounded-2xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 transition space-y-2"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <Edit3 className="w-5 h-5" />
            </div>
            <div className="text-base font-bold text-slate-900">
              Измени рута
            </div>
            <div className="text-xs text-slate-500">
              Промена на редослед, додавање или бришење дуќани
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('active')}
            className="text-left p-5 rounded-2xl bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 transition space-y-2"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Route className="w-5 h-5" />
            </div>
            <div className="text-base font-bold text-slate-900">
              Активна рута ({activeRouteStores.length})
            </div>
            <div className="text-xs text-slate-500">
              Секојдневна рута + дневна белешка за шоферот
            </div>
          </button>
        </div>
      </div>
    );
  }

  // КРЕИРАЈ РУТА (ПО РЕДОСЛЕД ОД EXCEL)
  if (screen === 'create') {
    const previewList =
      selectedRouteName === 'ALL'
        ? myOrderedStores
        : myOrderedStores.filter((s) => s.route.trim() === selectedRouteName);

    return (
      <div className="space-y-4">
        {renderHeader(
          'Креирај рута',
          'Поминување точно по редоследот од Excel',
          true
        )}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={selectedRouteName}
              onChange={(e) => setSelectedRouteName(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs bg-slate-50"
            >
              <option value="ALL">Сите рути ({myOrderedStores.length})</option>
              {uniqueRoutes.map((r) => (
                <option key={r} value={r}>
                  Рута: {r}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleCreateFromExcelOrder}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              Постави како Активна рута
            </button>
          </div>

          <div className="space-y-2">
            {previewList.map((s, idx) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 text-xs"
              >
                <div>
                  <span className="font-bold text-slate-900">
                    {idx + 1}. {s.name || 'Дуќан'}
                  </span>{' '}
                  <span className="text-slate-500">
                    (Шифра: {s.code || '—'} • Рута: {s.route || '—'})
                  </span>
                </div>
                {s.day && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-800 font-semibold">
                    {s.day}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ИЗМЕНИ РУТА
  if (screen === 'edit') {
    const editableStores = dailyRouteIds
      .map((id) => storeById.get(id))
      .filter((s): s is StoreRecord => Boolean(s));

    return (
      <div className="space-y-4">
        {renderHeader(
          'Измени рута',
          `${editableStores.length} дуќани во дневната рута`,
          true
        )}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex gap-2">
            <select
              value={storeToAddId}
              onChange={(e) => setStoreToAddId(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs bg-slate-50"
            >
              <option value="">Избери дуќан за додавање...</option>
              {myOrderedStores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code ? `${s.code} — ` : ''}
                  {s.name || 'Дуќан'}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddStoreToDaily}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
            >
              Додади
            </button>
          </div>

          <div className="space-y-2">
            {editableStores.map((s, idx) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 text-xs"
              >
                <div className="font-bold text-slate-900">
                  {idx + 1}. {s.name || 'Дуќан'}{' '}
                  <span className="font-normal text-slate-500">
                    (Шифра: {s.code || '—'})
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveDailyStop(idx, -1)}
                    disabled={idx === 0}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveDailyStop(idx, 1)}
                    disabled={idx === editableStores.length - 1}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeDailyStop(s.id)}
                    className="p-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // АКТИВНА РУТА (СЕКОЈ ДЕН + ДНЕВНА БЕЛЕШКА ЗА ШОФЕРОТ САМО ЗА ТОЈ ДЕН И ДОСТАВА)
  return (
    <div className="space-y-4">
      {renderHeader(
        'Активна рута',
        `Денес (${todayKey}) • ${activeRouteStores.length} дуќани`,
        true
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-600">
          Белешката за шоферот важи <strong>само за денес и за оваа достава</strong> (не стои трајно).
        </span>
        <select
          value={selectedRouteName}
          onChange={(e) => setSelectedRouteName(e.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs bg-slate-50"
        >
          <option value="ALL">Сите рути</option>
          {uniqueRoutes.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-3">
        {activeRouteStores.map((s, idx) => {
          const noteVal = getNoteValue(s.id);
          return (
            <div
              key={s.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {idx + 1}. {s.name || 'Дуќан'}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      (Шифра: {s.code || '—'} • Рута: {s.route || '—'})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs mt-1">
                    {s.phone && (
                      <a
                        href={cleanPhoneHref(s.phone)}
                        className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        {s.phone}
                      </a>
                    )}
                    {s.location && (
                      <a
                        href={buildMapsHref(s.location)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        Навигација
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  Забелешка за шоферот (работно време, прием на роба и сл. — само за денес):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={noteVal}
                    onChange={(e) =>
                      setDraftNotes((prev) => ({
                        ...prev,
                        [s.id]: e.target.value,
                      }))
                    }
                    placeholder="На пр. прием до 13:00, врата од позади..."
                    className="flex-1 rounded-xl border border-blue-300 px-3 py-1.5 text-xs bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveSingleNote(s.id)}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Зачувај
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}