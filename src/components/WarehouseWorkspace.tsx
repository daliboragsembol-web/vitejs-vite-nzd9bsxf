import React, { useState, useMemo } from 'react';
import {
  PackageCheck,
  PackageX,
  RefreshCw,
  LogOut,
  Truck,
  CheckCircle2,
  ClipboardList,
  X,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import type {
  AppUser,
  DriverRoutePlan,
  DriverRouteStop,
  UnloadedReasonType,
  CommercialistDeliveryNote,
} from '../App';
import { getTodayDateKey } from '../App';
import RezimeRuta from '../status-zavrseno-odlozeno/RezimeRuta';
import PrebaruvanjeIFilteri, {
  type StopStatusFilter,
} from '../prebaruvanje-i-filteri/PrebaruvanjeIFilteri';

interface WarehouseWorkspaceProps {
  user: AppUser;
  stores: StoreRecord[];
  driverRoutes: DriverRoutePlan[];
  commNotes?: CommercialistDeliveryNote[];
  isSyncing: boolean;
  onUpdateRoute: (plan: DriverRoutePlan) => void;
  onRefresh: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const UNLOADED_REASONS: UnloadedReasonType[] = [
  'Нема место',
  'Не е во рута за носење',
  'Шоферот не ја зел',
  'Опис',
];

export default function WarehouseWorkspace({
  user,
  stores,
  driverRoutes,
  commNotes = [],
  isSyncing,
  onUpdateRoute,
  onRefresh,
  onLogout,
  onNotify,
}: WarehouseWorkspaceProps) {
  const warehouseKey = (user.username || user.name || 'warehouse').trim();
  const todayKey = getTodayDateKey();

  const availableRoutes = useMemo(
    () =>
      driverRoutes.filter(
        (r) => Array.isArray(r.stops) && r.stops.length > 0
      ),
    [driverRoutes]
  );

  const [selectedRouteId, setSelectedRouteId] = useState<string>(() => {
    const active = availableRoutes.find((r) => r.isActive);
    return active?.id || availableRoutes[0]?.id || '';
  });

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StopStatusFilter>('all');
  const [isInventoryModalOpen, setIsInventoryModalOpen] =
    useState<boolean>(false);

  const currentRoute = useMemo(() => {
    return (
      availableRoutes.find((r) => r.id === selectedRouteId) ||
      availableRoutes.find((r) => r.isActive) ||
      availableRoutes[0] ||
      null
    );
  }, [availableRoutes, selectedRouteId]);

  const storeById = useMemo(() => {
    const map = new Map<string, StoreRecord>();
    stores.forEach((s) => {
      if (s?.id) map.set(String(s.id), s);
    });
    return map;
  }, [stores]);

  const todayNotesMap = useMemo(() => {
    const map = new Map<string, string>();
    (Array.isArray(commNotes) ? commNotes : []).forEach((n) => {
      if (n && n.dateKey === todayKey && String(n.noteText || '').trim()) {
        map.set(String(n.storeId), String(n.noteText).trim());
      }
    });
    return map;
  }, [commNotes, todayKey]);

  const getStopNote = (st: any, storeId: string) => {
    const parts = [
      String(st?.adminNote || '').trim(),
      todayNotesMap.get(String(storeId)) || '',
    ].filter(Boolean);
    return Array.from(new Set(parts)).join(' • ');
  };

  const handleLoadFullRoute = () => {
    if (!currentRoute) return;
    const updated: DriverRoutePlan = {
      ...currentRoute,
      updatedAt: Date.now(),
      fullRouteLoaded: true,
      stops: currentRoute.stops.map((st) => ({
        ...st,
        warehouseStatus: 'loaded',
        unloadedReason: undefined,
        unloadedNote: '',
      })),
    };
    onUpdateRoute(updated);
    onNotify(
      'success',
      `Означено како ТОВАРАНО цела рута за ${currentRoute.driverUsername}.`
    );
  };

  const handleUpdateStop = (
    stopIndex: number,
    patch: Partial<DriverRouteStop>
  ) => {
    if (!currentRoute) return;
    const nextStops = currentRoute.stops.map((st, idx) =>
      idx === stopIndex ? { ...st, ...patch } : st
    );
    const allLoaded = nextStops.every((st) => st.warehouseStatus === 'loaded');
    const updated: DriverRoutePlan = {
      ...currentRoute,
      updatedAt: Date.now(),
      fullRouteLoaded: allLoaded,
      stops: nextStops,
    };
    onUpdateRoute(updated);
  };

  const stopsStats = useMemo(() => {
    const stops = currentRoute?.stops || [];
    let pending = 0;
    let completed = 0;
    let postponed = 0;

    stops.forEach((s) => {
      const ws = s.warehouseStatus || 'pending';
      if (ws === 'loaded') completed += 1;
      else if (ws === 'unloaded') postponed += 1;
      else pending += 1;
    });

    return {
      total: stops.length,
      pending,
      completed,
      postponed,
    };
  }, [currentRoute]);

  const filteredStops = useMemo(() => {
    const stops = currentRoute?.stops || [];
    const q = searchQuery.trim().toLowerCase();

    return stops
      .map((stop, originalIndex) => ({ stop, originalIndex }))
      .reverse()
      .filter(({ stop }) => {
        const ws = stop.warehouseStatus || 'pending';
        if (statusFilter === 'completed' && ws !== 'loaded') return false;
        if (statusFilter === 'postponed' && ws !== 'unloaded') return false;
        if (statusFilter === 'pending' && ws !== 'pending') return false;

        if (!q) return true;
        const st: any = storeById.get(String(stop.storeId));
        const hay = [
          st?.name,
          st?.code,
          st?.address,
          st?.city,
          stop.unloadedReason,
          stop.unloadedNote,
        ]
          .map((v) => String(v || '').toLowerCase())
          .join(' ');
        return hay.includes(q);
      });
  }, [currentRoute, searchQuery, statusFilter, storeById]);

  const inventoryEmptyModal = isInventoryModalOpen ? (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={() => setIsInventoryModalOpen(false)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full min-h-[320px] p-5 flex flex-col justify-between gap-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div className="text-base font-extrabold text-slate-900">
            Попис
          </div>
          <button
            type="button"
            onClick={() => setIsInventoryModalOpen(false)}
            aria-label="Затвори прозорец за попис"
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1" />

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setIsInventoryModalOpen(false)}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold"
          >
            Затвори
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className="space-y-4">
      <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base md:text-lg font-bold text-slate-900">
            Аг Сембол — Магацин
          </h1>
          <p className="text-xs text-slate-500">
            Магационер: <strong>{warehouseKey}</strong> • Спремни рути за утовар
            во комбе (обратен редослед)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsInventoryModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Попис
          </button>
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

      {availableRoutes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">
          Нема креирани рути за утовар. Кога шоферот ќе зачува рута, таа ќе се
          појави тука.
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Truck className="w-4 h-4 text-slate-600" />
              <select
                value={currentRoute?.id || ''}
                onChange={(e) => {
                  setSelectedRouteId(e.target.value);
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-slate-50"
              >
                {availableRoutes.map((r, idx) => (
                  <option key={r.id} value={r.id}>
                    Рута #{idx + 1} — Шофер: {r.driverUsername} (
                    {r.stops.length} дуќани)
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleLoadFullRoute}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <PackageCheck className="w-4 h-4" />
              Товарано цела рута
            </button>
          </div>

          {currentRoute && (
            <>
              <RezimeRuta
                total={stopsStats.total}
                pending={stopsStats.pending}
                completed={stopsStats.completed}
                postponed={stopsStats.postponed}
              />

              <PrebaruvanjeIFilteri
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
                counts={{
                  all: stopsStats.total,
                  pending: stopsStats.pending,
                  completed: stopsStats.completed,
                  postponed: stopsStats.postponed,
                }}
                placeholder="Барај по име, шифра или адреса..."
              />

              {filteredStops.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
                  Нема стопови што одговараат на избраниот филтер или
                  пребарување.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredStops.map(({ stop, originalIndex }, loadIdx) => {
                    const st: any = storeById.get(String(stop.storeId));
                    const wStatus = stop.warehouseStatus || 'pending';
                    const combinedNote = getStopNote(st, String(stop.storeId));

                    return (
                      <div
                        key={`${stop.storeId}-${originalIndex}`}
                        className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {loadIdx + 1}. утовар (во рута #
                              {originalIndex + 1}) — {st?.name || 'Дуќан'}{' '}
                              <span className="text-xs font-normal text-slate-500">
                                (Шифра: {st?.code || '—'} • Шофер:{' '}
                                {currentRoute.driverUsername})
                              </span>
                            </div>
                            {combinedNote && (
                              <div className="text-xs text-amber-800 mt-0.5">
                                Забелешка: {combinedNote}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateStop(originalIndex, {
                                  warehouseStatus: 'loaded',
                                  unloadedReason: undefined,
                                  unloadedNote: '',
                                })
                              }
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 ${
                                wStatus === 'loaded'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Товарано
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateStop(originalIndex, {
                                  warehouseStatus: 'unloaded',
                                  unloadedReason:
                                    stop.unloadedReason || 'Нема место',
                                })
                              }
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 ${
                                wStatus === 'unloaded'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-rose-50 text-rose-800 border border-rose-200'
                              }`}
                            >
                              <PackageX className="w-3.5 h-3.5" />
                              Нетоварено
                            </button>
                          </div>
                        </div>

                        {wStatus === 'unloaded' && (
                          <div className="rounded-xl bg-rose-50/70 border border-rose-200 p-3 space-y-2">
                            <label className="block text-xs font-bold text-rose-900">
                              Причина зошто е нетоварено:
                            </label>
                            <select
                              value={stop.unloadedReason || 'Нема место'}
                              onChange={(e) =>
                                handleUpdateStop(originalIndex, {
                                  unloadedReason: e.target
                                    .value as UnloadedReasonType,
                                })
                              }
                              className="w-full rounded-xl border border-rose-300 px-3 py-2 text-xs bg-white"
                            >
                              {UNLOADED_REASONS.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>

                            {stop.unloadedReason === 'Опис' && (
                              <input
                                type="text"
                                value={stop.unloadedNote || ''}
                                onChange={(e) =>
                                  handleUpdateStop(originalIndex, {
                                    unloadedNote: e.target.value,
                                  })
                                }
                                placeholder="Напиши опис зошто не е товарено..."
                                className="w-full rounded-xl border border-rose-300 px-3 py-2 text-xs bg-white"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      {inventoryEmptyModal}
    </div>
  );
}
