import React, { useMemo, useState } from 'react';
import {
  Download,
  MapPin,
  Clock,
  Navigation,
  AlertTriangle,
  Filter,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';

export interface RouteActivityLogEntry {
  id: string;
  dateKey: string; // YYYY-MM-DD
  username: string;
  role: 'driver' | 'commercialist';
  storeId?: string;
  storeCode?: string;
  storeName?: string;
  lat?: number;
  lng?: number;
  arrivedAt?: string; // ISO или HH:mm
  departedAt?: string; // ISO или HH:mm
  durationMinutes?: number;
  legDistanceKm?: number;
  isOnPlannedRoute?: boolean;
  status?: string;
}

interface AdminRouteReportsProps {
  stores?: StoreRecord[];
  activityLogs?: RouteActivityLogEntry[];
  users?: Array<{ username: string; name?: string; role?: string }>;
}

type RoleFilter = 'all_drivers' | 'all_commercialists' | 'all_users' | 'specific_user';

function getYesterdayDateKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getTodayKey(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getOffsetDateKey(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatMinutesToDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} мин`;
  return `${h}ч ${m}мин`;
}

function calcDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export default function AdminRouteReports({
  stores = [],
  activityLogs = [],
  users = [],
}: AdminRouteReportsProps) {
  const yesterday = useMemo(() => getYesterdayDateKey(), []);

  const [dateFrom, setDateFrom] = useState<string>(yesterday);
  const [dateTo, setDateTo] = useState<string>(yesterday);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all_drivers');
  const [selectedUser, setSelectedUser] = useState<string>('');
  const [minStopMinutes, setMinStopMinutes] = useState<number>(0);
  const [customMinInput, setCustomMinInput] = useState<string>('');
  const [onlyUnplannedStops, setOnlyUnplannedStops] = useState<boolean>(false);

  const storeMap = useMemo(() => {
    const map = new Map<string, any>();
    (Array.isArray(stores) ? stores : []).forEach((s: any) => {
      if (s?.id) map.set(String(s.id), s);
    });
    return map;
  }, [stores]);

  const availableUsers = useMemo(() => {
    const map = new Map<string, { username: string; role: string }>();
    (Array.isArray(users) ? users : []).forEach((u) => {
      if (u?.username) {
        map.set(u.username, {
          username: u.username,
          role: String(u.role || 'user'),
        });
      }
    });
    (Array.isArray(activityLogs) ? activityLogs : []).forEach((log) => {
      if (log?.username && !map.has(log.username)) {
        map.set(log.username, {
          username: log.username,
          role: log.role,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.username.localeCompare(b.username)
    );
  }, [users, activityLogs]);

  const effectiveThreshold = useMemo(() => {
    const parsed = Number.parseInt(customMinInput, 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
    return minStopMinutes;
  }, [customMinInput, minStopMinutes]);

  const normalizedLogs = useMemo(() => {
    const raw = Array.isArray(activityLogs) ? activityLogs : [];
    const from = dateFrom || yesterday;
    const to = dateTo || from;
    const minD = from <= to ? from : to;
    const maxD = from <= to ? to : from;

    const filteredByDateAndUser = raw.filter((entry) => {
      if (!entry?.dateKey) return false;
      if (entry.dateKey < minD || entry.dateKey > maxD) return false;

      if (roleFilter === 'all_drivers' && entry.role !== 'driver') {
        return false;
      }
      if (
        roleFilter === 'all_commercialists' &&
        entry.role !== 'commercialist'
      ) {
        return false;
      }
      if (
        roleFilter === 'specific_user' &&
        selectedUser &&
        entry.username !== selectedUser
      ) {
        return false;
      }
      return true;
    });

    // Групираме по корисник и ден за да пресметаме растојанија и статуси во рута
    const grouped = new Map<string, RouteActivityLogEntry[]>();
    filteredByDateAndUser.forEach((item) => {
      const key = `${item.dateKey}|${item.username}`;
      const list = grouped.get(key) || [];
      list.push(item);
      grouped.set(key, list);
    });

    const enriched: Array<{
      id: string;
      dateKey: string;
      username: string;
      role: 'driver' | 'commercialist';
      placeLabel: string;
      storeCode: string;
      isOnPlannedRoute: boolean;
      durationMinutes: number;
      distanceKm: number;
      arrivedAt: string;
      departedAt: string;
      coordsText: string;
      status: string;
    }> = [];

    grouped.forEach((items) => {
      let prevCoords: { lat: number; lng: number } | null = null;
      items.forEach((item, idx) => {
        const linkedStore = item.storeId ? storeMap.get(String(item.storeId)) : null;
        const hasCoords =
          typeof item.lat === 'number' && typeof item.lng === 'number';
        const currCoords = hasCoords
          ? { lat: item.lat!, lng: item.lng! }
          : null;

        let legKm = typeof item.legDistanceKm === 'number' ? item.legDistanceKm : 0;
        if (!legKm && prevCoords && currCoords) {
          legKm = calcDistanceKm(prevCoords, currCoords);
        }
        if (currCoords) {
          prevCoords = currCoords;
        }

        const isPlanned =
          typeof item.isOnPlannedRoute === 'boolean'
            ? item.isOnPlannedRoute
            : Boolean(linkedStore || item.storeId);

        const placeName =
          item.storeName ||
          linkedStore?.name ||
          (isPlanned ? `Точка #${idx + 1}` : 'Необележано место (надвор од рута)');

        const code = item.storeCode || linkedStore?.code || '—';
        const dur = Math.max(0, Number(item.durationMinutes || 0));

        enriched.push({
          id: item.id || `${item.dateKey}-${item.username}-${idx}`,
          dateKey: item.dateKey,
          username: item.username,
          role: item.role,
          placeLabel: placeName,
          storeCode: String(code),
          isOnPlannedRoute: isPlanned,
          durationMinutes: dur,
          distanceKm: Number(legKm.toFixed(2)),
          arrivedAt: item.arrivedAt || '—',
          departedAt: item.departedAt || '—',
          coordsText: currCoords
            ? `${currCoords.lat.toFixed(4)}, ${currCoords.lng.toFixed(4)}`
            : 'Нема GPS',
          status: item.status || (isPlanned ? 'Во рута' : 'Надвор од рута'),
        });
      });
    });

    return enriched;
  }, [
    activityLogs,
    dateFrom,
    dateTo,
    yesterday,
    roleFilter,
    selectedUser,
    storeMap,
  ]);

  const displayedRows = useMemo(() => {
    const rows = normalizedLogs.filter((r) => {
      if (effectiveThreshold > 0 && r.durationMinutes <= effectiveThreshold) {
        return false;
      }
      if (onlyUnplannedStops && r.isOnPlannedRoute) {
        return false;
      }
      return true;
    });

    if (effectiveThreshold > 0) {
      return [...rows].sort((a, b) => b.durationMinutes - a.durationMinutes);
    }
    return rows;
  }, [normalizedLogs, effectiveThreshold, onlyUnplannedStops]);

  const summary = useMemo(() => {
    const totalKm = displayedRows.reduce((acc, r) => acc + r.distanceKm, 0);
    const totalStopMin = displayedRows.reduce(
      (acc, r) => acc + r.durationMinutes,
      0
    );
    // Проценето време на возење: ако има км, приближно 40 km/h кога нема посебен лог за возење
    const estimatedDrivingMin = totalKm > 0 ? Math.round((totalKm / 40) * 60) : 0;
    const unplannedCount = displayedRows.filter(
      (r) => !r.isOnPlannedRoute
    ).length;
    const plannedCount = displayedRows.filter((r) => r.isOnPlannedRoute).length;
    const overThresholdCount =
      effectiveThreshold > 0
        ? displayedRows.filter((r) => r.durationMinutes > effectiveThreshold).length
        : 0;

    return {
      totalKm: Number(totalKm.toFixed(1)),
      estimatedDrivingMin,
      totalStopMin,
      totalStops: displayedRows.length,
      plannedCount,
      unplannedCount,
      overThresholdCount,
    };
  }, [displayedRows, effectiveThreshold]);

  const handleExportCsvForExcel = () => {
    const headers = [
      'Датум',
      'Корисник',
      'Улога',
      'Шифра',
      'Место / Дуќан',
      'Тип на локација',
      'Пристигнување',
      'Заминување',
      'Стоење (мин)',
      'Растојание (km)',
      'GPS Координати',
      'Статус',
    ];

    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      const clean = s.replace(/"/g, '""');
      return `"${clean}"`;
    };

    const lines = [
      headers.map(escapeCsv).join(';'),
      ...displayedRows.map((r) =>
        [
          r.dateKey,
          r.username,
          r.role === 'driver' ? 'Шофер' : 'Комерцијалист',
          r.storeCode,
          r.placeLabel,
          r.isOnPlannedRoute ? 'Во рута' : 'Надвор од рута',
          r.arrivedAt,
          r.departedAt,
          r.durationMinutes,
          r.distanceKm,
          r.coordsText,
          r.status,
        ]
          .map(escapeCsv)
          .join(';')
      ),
    ];

    // UTF-8 BOM за кирилицата во Excel да се отвора правилно
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `izveshtaj-ruti_${dateFrom || yesterday}_${dateTo || yesterday}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {/* Горна лента: Филтри + Експорт во Excel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Извештаи за рути, возење и стоење
            </h2>
            <p className="text-xs text-slate-500">
              По дифолт прикажува вчерашен ден ({yesterday}). Поддржува филтер по
              кориснички групи, праг на минути и обележување места надвор од
              рута.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCsvForExcel}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Download className="w-4 h-4" />
            Извези во Excel (.csv)
          </button>
        </div>

        {/* Брзи копчиња за датум */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDateFrom(yesterday);
              setDateTo(yesterday);
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Вчера
          </button>
          <button
            type="button"
            onClick={() => {
              const t = getTodayKey();
              setDateFrom(t);
              setDateTo(t);
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Денес
          </button>
          <button
            type="button"
            onClick={() => {
              setDateFrom(getOffsetDateKey(1));
              setDateTo(getTodayKey());
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Последни 2 дена
          </button>
          <button
            type="button"
            onClick={() => {
              setDateFrom(getOffsetDateKey(6));
              setDateTo(getTodayKey());
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Последни 7 дена
          </button>
        </div>

        {/* Датум од-до, корисници и праг на минути */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Датум од
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Датум до
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Корисници / Улога
            </label>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
            >
              <option value="all_drivers">Сите шофери</option>
              <option value="all_commercialists">Сите комерцијалисти</option>
              <option value="all_users">Сите корисници</option>
              <option value="specific_user">Конкретен корисник...</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Стоење над (мин)
            </label>
            <div className="flex items-center gap-1.5">
              <select
                value={minStopMinutes}
                onChange={(e) => {
                  setCustomMinInput('');
                  setMinStopMinutes(Number(e.target.value));
                }}
                className="flex-1 rounded-xl border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
              >
                <option value={0}>Сите стоења</option>
                <option value={15}>Над 15 мин</option>
                <option value={20}>Над 20 мин</option>
                <option value={30}>Над 30 мин</option>
                <option value={40}>Над 40 мин</option>
                <option value={60}>Над 60 мин</option>
              </select>
              <input
                type="text"
                inputMode="numeric"
                value={customMinInput}
                onChange={(e) =>
                  setCustomMinInput(e.target.value.replace(/[^\d]/g, ''))
                }
                placeholder="мин"
                className="w-16 rounded-xl border border-slate-300 px-2 py-1.5 text-sm bg-white text-center"
              />
            </div>
          </div>
        </div>

        {roleFilter === 'specific_user' && (
          <div className="max-w-sm">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Избери корисник
            </label>
            <select
              value={selectedUser}
              onChange={(e) => setSelectedUser(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
            >
              <option value="">-- Одбери корисник --</option>
              {availableUsers.map((u) => (
                <option key={u.username} value={u.username}>
                  {u.username} ({u.role})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyUnplannedStops}
              onChange={(e) => setOnlyUnplannedStops(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-amber-600"
            />
            Само стоења на места НЕобележани со рутата (надвор од рута)
          </label>

          {effectiveThreshold > 0 && (
            <span className="text-xs font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
              Активен филтер: стоења &gt; {effectiveThreshold} мин (сортирано од
              најдолго)
            </span>
          )}
        </div>
      </div>

      {/* Збирен преглед горе */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <Navigation className="w-3.5 h-3.5 text-blue-600" />
            Помината рута
          </div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {summary.totalKm} km
          </div>
          <div className="text-[11px] text-slate-500">
            Возење (проц.): ~{formatMinutesToDuration(summary.estimatedDrivingMin)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <Clock className="w-3.5 h-3.5 text-indigo-600" />
            Стоење во место
          </div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {formatMinutesToDuration(summary.totalStopMin)}
          </div>
          <div className="text-[11px] text-slate-500">
            Вкупно запишани стоења: {summary.totalStops}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <MapPin className="w-3.5 h-3.5 text-emerald-600" />
            Во рута / Надвор од рута
          </div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {summary.plannedCount} /{' '}
            <span className="text-amber-700">{summary.unplannedCount}</span>
          </div>
          <div className="text-[11px] text-slate-500">
            Точки од рута vs. необележани места
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            Над избран праг
          </div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {effectiveThreshold > 0 ? summary.overThresholdCount : '—'}
          </div>
          <div className="text-[11px] text-slate-500">
            {effectiveThreshold > 0
              ? `Задржувања над ${effectiveThreshold} мин`
              : 'Одбери минути за праг'}
          </div>
        </div>
      </div>

      {/* Листа на стоења и активности */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-slate-800 inline-flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-600" />
            Детален преглед на локации и задржувања ({displayedRows.length})
          </div>
        </div>

        {displayedRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center space-y-1">
            <div className="text-sm font-bold text-slate-700">
              Нема запишани логови за избраниот период и филтри.
            </div>
            <div className="text-xs text-slate-500">
              Провери дали за избраниот датум ({dateFrom || yesterday} –{' '}
              {dateTo || yesterday}) има испратени GPS/активност логови во
              базата или смени го датумот/прагот на минути.
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {displayedRows.map((row) => (
              <div
                key={row.id}
                className={`px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${
                  !row.isOnPlannedRoute ? 'bg-amber-50/50' : 'bg-white'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-extrabold text-slate-900">
                      {row.placeLabel}
                    </span>
                    {row.storeCode !== '—' && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {row.storeCode}
                      </span>
                    )}
                    {row.isOnPlannedRoute ? (
                      <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        Во рута
                      </span>
                    ) : (
                      <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-200 text-amber-950">
                        Надвор од рута (необележано)
                      </span>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-600">
                    <b>{row.username}</b> ({row.role === 'driver' ? 'Шофер' : 'Комерцијалист'}) •{' '}
                    {row.dateKey} • Време: {row.arrivedAt} – {row.departedAt} •{' '}
                    {row.coordsText}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div
                    className={`text-xs font-extrabold ${
                      effectiveThreshold > 0 &&
                      row.durationMinutes > effectiveThreshold
                        ? 'text-rose-700'
                        : 'text-slate-900'
                    }`}
                  >
                    Стоење: {row.durationMinutes} мин
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Растојание: {row.distanceKm} km
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
