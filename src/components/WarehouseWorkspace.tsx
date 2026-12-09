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
