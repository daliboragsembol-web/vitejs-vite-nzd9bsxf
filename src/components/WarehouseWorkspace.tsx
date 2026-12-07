import React, { useState, useMemo } from 'react';
import {
  PackageCheck,
  PackageX,
  RefreshCw,
  LogOut,
  Truck,
  CheckCircle2,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import type {
  AppUser,
  DriverRoutePlan,
  DriverRouteStop,
  UnloadedReasonType,
} from '../App';

interface WarehouseWorkspaceProps {
  user: AppUser;
  stores: StoreRecord[];
  driverRoutes: DriverRoutePlan[];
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
  isSyncing,
  onUpdateRoute,
  onRefresh,
  onLogout,
  onNotify,
}: WarehouseWorkspaceProps) {
  const warehouseKey = (user.username || user.name || 'warehouse').trim();

  const availableRoutes = useMemo(
    () => driverRoutes.filter((r) => Array.isArray(r.stops) && r.stops.length > 0),
    [driverRoutes]
  );

  const [selectedRouteId, setSelectedRouteId] = useState<string>(() => {
    const active = availableRoutes.find((r) => r.isActive);
    return active?.id || availableRoutes[0]?.id || '';
  });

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
    stores.forEach((s) => map.set(s.id, s));
    return map;
  }, [stores]);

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
    onNotify('success', `Означено како ТОВАРАНО цела рута за ${currentRoute.driverUsername}.`);
  };

  const handleUpdateStop = (
    storeId: string,
    patch: Partial<DriverRouteStop>
  ) => {
    if (!currentRoute) return;
    const nextStops = currentRoute.stops.map((st) =>
      st.storeId === storeId ? { ...st, ...patch } : st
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

  return (
    <div className="space-y-4">
      <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base md:text-lg font-bold text-slate-900">
            Аг Сембол — Магацин
          </h1>
          <p className="text-xs text-slate-500">
            Магационер: <strong>{warehouseKey}</strong> • Спремни рути за утовар во комбе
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
          Нема креирани рути за утовар. Кога шоферот ќе зачува рута, таа ќе се појави тука.
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Truck className="w-4 h-4 text-slate-600" />
              <select
                value={currentRoute?.id || ''}
                onChange={(e) => setSelectedRouteId(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-slate-50"
              >
                {availableRoutes.map((r, idx) => (
                  <option key={r.id} value={r.id}>
                    Рута #{idx + 1} — Шофер: {r.driverUsername} ({r.stops.length} дуќани)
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
            <div className="space-y-2.5">
              {currentRoute.stops.map((stop, idx) => {
                const st = storeById.get(stop.storeId);
                const wStatus = stop.warehouseStatus || 'pending';

                return (
                  <div
                    key={stop.storeId}
                    className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {idx + 1}. {st?.name || 'Дуќан'}{' '}
                          <span className="text-xs font-normal text-slate-500">
                            (Шифра: {st?.code || '—'} • Шофер:{' '}
                            {currentRoute.driverUsername})
                          </span>
                        </div>
                        {st?.adminNote?.trim() && (
                          <div className="text-xs text-amber-800 mt-0.5">
                            Забелешка: {st.adminNote}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateStop(stop.storeId, {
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
                            handleUpdateStop(stop.storeId, {
                              warehouseStatus: 'unloaded',
                              unloadedReason: stop.unloadedReason || 'Нема место',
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
                            handleUpdateStop(stop.storeId, {
                              unloadedReason: e.target.value as UnloadedReasonType,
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
                              handleUpdateStop(stop.storeId, {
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
    </div>
  );
}