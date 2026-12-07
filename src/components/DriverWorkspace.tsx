import React, { useState, useMemo } from 'react';
import {
  Camera,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import type {
  AppUser,
  DriverRoutePlan,
  DriverRouteStop,
  DelayReasonType,
  CommercialistDeliveryNote,
} from '../App';
import { getTodayDateKey } from '../App';

type DriverScreen = 'menu' | 'create' | 'active' | 'load';

const DELAY_REASONS: DelayReasonType[] = [
  'Не ја сака робата',
  'Нема пари',
  'Затворен дуќан',
  'Погрешна локација',
  'Останато',
];

interface DriverWorkspaceProps {
  user: AppUser;
  stores: StoreRecord[];
  driverRoutes: DriverRoutePlan[];
  commNotes: CommercialistDeliveryNote[];
  isSyncing: boolean;
  onSaveRoute: (plan: DriverRoutePlan) => void;
  onRefresh: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export default function DriverWorkspace({
  user,
  stores,
  driverRoutes,
  commNotes,
  isSyncing,
  onSaveRoute,
  onRefresh,
  onLogout,
  onNotify,
}: DriverWorkspaceProps) {
  const driverKey = String(user?.username || user?.name || 'driver').trim();
  const safeStores = Array.isArray(stores) ? stores.filter(Boolean) : [];
  const safeRoutes = Array.isArray(driverRoutes)
    ? driverRoutes.filter(Boolean)
    : [];
  const safeNotes = Array.isArray(commNotes) ? commNotes.filter(Boolean) : [];

  const activeRoute = useMemo(() => {
    const mine = safeRoutes.filter(
      (r) =>
        String(r.driverUsername || '').trim().toLowerCase() ===
          driverKey.toLowerCase() && Array.isArray(r.stops)
    );
    return mine.find((r) => r.isActive) || mine[0] || null;
  }, [safeRoutes, driverKey]);

  const [screen, setScreen] = useState<DriverScreen>('menu');
  const [draftStoreIds, setDraftStoreIds] = useState<string[]>([]);
  const [singleInput, setSingleInput] = useState('');
  const [groupRoute, setGroupRoute] = useState('');
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoCodes, setPhotoCodes] = useState('');
  const [showOverview, setShowOverview] = useState(false);

  const storeById = useMemo(() => {
    const map = new Map<string, StoreRecord>();
    safeStores.forEach((s) => {
      if (s.id) map.set(s.id, s);
    });
    return map;
  }, [safeStores]);

  const routesList = useMemo(
    () =>
      Array.from(
        new Set(safeStores.map((s) => String(s.route || '').trim()).filter(Boolean))
      ),
    [safeStores]
  );

  const todayNotesMap = useMemo(() => {
    const today = getTodayDateKey();
    const map = new Map<string, string>();
    safeNotes.forEach((n) => {
      if (n.dateKey === today && String(n.noteText || '').trim()) {
        map.set(String(n.storeId), String(n.noteText));
      }
    });
    return map;
  }, [safeNotes]);

  const openCreate = () => {
    setDraftStoreIds([]);
    setPhotoPreview('');
    setPhotoCodes('');
    setShowOverview(false);
    setScreen('create');
  };

  const openEditActive = () => {
    if (!activeRoute) {
      openCreate();
      return;
    }
    setDraftStoreIds(activeRoute.stops.map((st) => st.storeId));
    setPhotoPreview('');
    setPhotoCodes('');
    setShowOverview(false);
    setScreen('create');
  };

  const addStoreId = (id: string) => {
    if (!id) return;
    setDraftStoreIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleAddSingle = () => {
    const q = singleInput.trim().toLowerCase();
    if (!q) return;
    const found = safeStores.find(
      (s) =>
        String(s.code || '').trim().toLowerCase() === q ||
        String(s.code || '').trim().replace(/^0+/, '').toLowerCase() ===
          q.replace(/^0+/, '') ||
        String(s.name || '').toLowerCase().includes(q)
    );
    if (!found) {
      onNotify('error', `Не е најден дуќан: ${singleInput}`);
      return;
    }
    addStoreId(found.id);
    setSingleInput('');
    onNotify('success', `Додаден: ${found.name || found.code}`);
  };

  const handleAddGroup = () => {
    if (!groupRoute) {
      onNotify('error', 'Избери рута за групно додавање.');
      return;
    }
    const matching = safeStores.filter(
      (s) => String(s.route || '').trim() === groupRoute
    );
    if (!matching.length) {
      onNotify('error', 'Нема дуќани за избраната рута.');
      return;
    }
    setDraftStoreIds((prev) => {
      const set = new Set(prev);
      matching.forEach((m) => set.add(m.id));
      return Array.from(set);
    });
    onNotify('success', `Додадени ${matching.length} дуќани.`);
  };

  const handlePhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleAddPhotoCodes = () => {
    const parts = photoCodes
      .split(/[\s,;|\n]+/)
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    if (!parts.length) return;

    let added = 0;
    parts.forEach((code) => {
      const found = safeStores.find(
        (s) =>
          String(s.code || '').trim().toLowerCase() === code ||
          String(s.code || '').trim().replace(/^0+/, '').toLowerCase() ===
            code.replace(/^0+/, '')
      );
      if (found) {
        addStoreId(found.id);
        added += 1;
      }
    });

    if (added > 0) {
      setPhotoCodes('');
      onNotify('success', `Додадени ${added} дуќани од сликата.`);
    } else {
      onNotify('error', 'Нема совпаѓање за внесените шифри.');
    }
  };

  const moveStop = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draftStoreIds.length) return;
    const copy = [...draftStoreIds];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setDraftStoreIds(copy);
  };

  const removeStop = (idx: number) => {
    setDraftStoreIds((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveRoute = () => {
    if (!draftStoreIds.length) {
      onNotify('error', 'Додади барем еден дуќан.');
      return;
    }

    const oldMap = new Map<string, DriverRouteStop>();
    if (activeRoute) {
      activeRoute.stops.forEach((st) => oldMap.set(st.storeId, st));
    }

    const stops: DriverRouteStop[] = draftStoreIds.map((storeId) => {
      const old = oldMap.get(storeId);
      return {
        storeId,
        deliveryStatus: old?.deliveryStatus || 'pending',
        delayReason: old?.delayReason,
        delayNote: old?.delayNote || '',
        warehouseStatus: old?.warehouseStatus || 'pending',
        unloadedReason: old?.unloadedReason,
        unloadedNote: old?.unloadedNote || '',
      };
    });

    const now = Date.now();
    onSaveRoute({
      id: activeRoute?.id || `route-${now}`,
      driverUsername: driverKey,
      createdAt: activeRoute?.createdAt || now,
      updatedAt: now,
      isActive: true,
      fullRouteLoaded: activeRoute?.fullRouteLoaded || false,
      stops,
    });
    onNotify('success', 'Рутата е зачувана.');
    setScreen('active');
  };

  const updateStop = (storeId: string, patch: Partial<DriverRouteStop>) => {
    if (!activeRoute) return;
    onSaveRoute({
      ...activeRoute,
      updatedAt: Date.now(),
      stops: activeRoute.stops.map((st) =>
        st.storeId === storeId ? { ...st, ...patch } : st
      ),
    });
  };

  const topBar = (title: string, canBack: boolean) => (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 className="text-base font-bold text-slate-900">{title}</h1>
        <p className="text-xs text-slate-500">Шофер: {driverKey}</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isSyncing}
          className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Освежи
        </button>
        {canBack && (
          <button
            type="button"
            onClick={() => setScreen('menu')}
            className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
          >
            Назад
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1"
        >
          <LogOut className="w-3.5 h-3.5" />
          Одлогирај се
        </button>
      </div>
    </div>
  );

  if (screen === 'menu') {
    return (
      <div className="space-y-4">
        {topBar('Шофер — Главно мени', false)}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={openCreate}
            className="p-5 rounded-2xl bg-white border border-slate-200 text-left space-y-1 hover:border-blue-400"
          >
            <div className="text-sm font-bold text-blue-700">1. Креирај рута</div>
            <div className="text-xs text-slate-500">
              По шифра, име, рута или слика со камера
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('active')}
            className="p-5 rounded-2xl bg-white border border-slate-200 text-left space-y-1 hover:border-emerald-400"
          >
            <div className="text-sm font-bold text-emerald-700">
              2. Активна рута ({activeRoute?.stops.length || 0})
            </div>
            <div className="text-xs text-slate-500">
              Завршено / Одложено, причини и белешки
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('load')}
            className="p-5 rounded-2xl bg-white border border-slate-200 text-left space-y-1 hover:border-amber-400"
          >
            <div className="text-sm font-bold text-amber-800">
              3. Утовар комбе
            </div>
            <div className="text-xs text-slate-500">
              Обратен редослед (последниот дуќан е прв)
            </div>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="p-5 rounded-2xl bg-white border border-rose-200 text-left space-y-1 hover:bg-rose-50/40"
          >
            <div className="text-sm font-bold text-rose-700">
              4. Одлогирај се / Назад
            </div>
            <div className="text-xs text-slate-500">Излез од профилот</div>
          </button>
        </div>
      </div>
    );
  }

  if (screen === 'create') {
    const estMin =
      draftStoreIds.length > 0
        ? draftStoreIds.length * 12 + (draftStoreIds.length - 1) * 8
        : 0;

    return (
      <div className="space-y-4">
        {topBar('Креирај рута', true)}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={singleInput}
              onChange={(e) => setSingleInput(e.target.value)}
              placeholder="Шифра или име на дуќан..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={handleAddSingle}
              className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Додади
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={groupRoute}
              onChange={(e) => setGroupRoute(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Избери рута...</option>
              {routesList.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddGroup}
              className="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
            >
              Додади рута
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer">
              <Camera className="w-3.5 h-3.5" />
              Сликај аналитика (камера)
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoFile}
                className="hidden"
              />
            </label>

            {photoPreview && (
              <div className="space-y-2">
                <img
                  src={photoPreview}
                  alt="Аналитика"
                  className="max-h-52 rounded-xl border border-slate-200"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={photoCodes}
                    onChange={(e) => setPhotoCodes(e.target.value)}
                    placeholder="Шифри од слика (на пр. 002524, 003090)..."
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddPhotoCodes}
                    className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
                  >
                    Внеси шифри
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900">
              Дуќани во рута ({draftStoreIds.length})
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowOverview((v) => !v)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-bold"
              >
                Преглед на цела рута
              </button>
              <button
                type="button"
                onClick={handleSaveRoute}
                className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                Зачувај рута
              </button>
            </div>
          </div>

          {showOverview && draftStoreIds.length > 0 && (
            <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs space-y-1">
              <div className="font-bold">
                Идеална линија • Проценето време: ~{estMin} мин
              </div>
              <div>
                {draftStoreIds
                  .map((id, i) => {
                    const st = storeById.get(id);
                    return `${i + 1}. ${st?.name || st?.code || id}`;
                  })
                  .join(' → ')}
              </div>
            </div>
          )}

          <div className="space-y-2">
            {draftStoreIds.map((id, idx) => {
              const st = storeById.get(id);
              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 bg-slate-50 text-xs"
                >
                  <span className="font-semibold truncate">
                    {idx + 1}. {st?.name || 'Дуќан'} ({st?.code || '—'})
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveStop(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded bg-white border disabled:opacity-40"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStop(idx, 1)}
                      disabled={idx === draftStoreIds.length - 1}
                      className="p-1 rounded bg-white border disabled:opacity-40"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeStop(idx)}
                      className="p-1 rounded bg-rose-50 text-rose-700 border border-rose-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (screen === 'active') {
    return (
      <div className="space-y-4">
        {topBar('Активна рута', true)}

        {!activeRoute || activeRoute.stops.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
            <p className="text-xs text-slate-600">Нема активна рута.</p>
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
            >
              Креирај рута
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={openEditActive}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
              >
                Измени рута
              </button>
            </div>

            {activeRoute.stops.map((stop, idx) => {
              const st = storeById.get(stop.storeId);
              const dailyNote = todayNotesMap.get(stop.storeId);
              const status = stop.deliveryStatus || 'pending';

              return (
                <div
                  key={stop.storeId}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        {idx + 1}. {st?.name || 'Дуќан'} ({st?.code || '—'})
                      </div>
                      <div className="text-slate-500">
                        {st?.phone ? `Тел: ${st.phone}` : ''}{' '}
                        {st?.location ? `• Локација: ${st.location}` : ''}
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateStop(stop.storeId, {
                            deliveryStatus: 'completed',
                            delayReason: undefined,
                            delayNote: '',
                          })
                        }
                        className={`px-3 py-1.5 rounded-xl font-bold ${
                          status === 'completed'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        Завршено
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateStop(stop.storeId, {
                            deliveryStatus: 'delayed',
                            delayReason: stop.delayReason || 'Затворен дуќан',
                          })
                        }
                        className={`px-3 py-1.5 rounded-xl font-bold ${
                          status === 'delayed'
                            ? 'bg-amber-600 text-white'
                            : 'bg-amber-50 text-amber-900 border border-amber-200'
                        }`}
                      >
                        Одложено
                      </button>
                    </div>
                  </div>

                  {st?.adminNote && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-950">
                      Забелешка: {st.adminNote}
                    </div>
                  )}

                  {dailyNote && (
                    <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-blue-950">
                      Дневна белешка за денес: {dailyNote}
                    </div>
                  )}

                  {status === 'delayed' && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 space-y-2">
                      <select
                        value={stop.delayReason || 'Затворен дуќан'}
                        onChange={(e) =>
                          updateStop(stop.storeId, {
                            delayReason: e.target.value as DelayReasonType,
                          })
                        }
                        className="w-full rounded-lg border border-rose-300 px-2.5 py-1.5 bg-white"
                      >
                        {DELAY_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>

                      {stop.delayReason === 'Останато' && (
                        <input
                          type="text"
                          value={stop.delayNote || ''}
                          onChange={(e) =>
                            updateStop(stop.storeId, {
                              delayNote: e.target.value,
                            })
                          }
                          placeholder="Напиши причина..."
                          className="w-full rounded-lg border border-rose-300 px-2.5 py-1.5 bg-white"
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const reversed = activeRoute ? [...activeRoute.stops].reverse() : [];

  return (
    <div className="space-y-4">
      {topBar('Утовар комбе (обратен редослед)', true)}
      {reversed.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-600">
          Нема активна рута за утовар.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
          {reversed.map((stItem, idx) => {
            const st = storeById.get(stItem.storeId);
            return (
              <div
                key={stItem.storeId}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 bg-slate-50"
              >
                <span className="font-bold">
                  {idx + 1}. {st?.name || 'Дуќан'} ({st?.code || '—'})
                </span>
                <span className="text-slate-600">
                  {stItem.warehouseStatus === 'loaded'
                    ? 'Товарано'
                    : stItem.warehouseStatus === 'unloaded'
                    ? 'Нетоварено'
                    : 'Чека утовар'}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}