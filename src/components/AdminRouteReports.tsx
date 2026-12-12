import React, { useMemo, useState } from 'react';
import {
  Download,
  MapPin,
  Clock,
  Navigation,
  AlertTriangle,
  Users,
  Eye,
  X,
  CheckCircle2,
  LocateFixed,
  Activity,
  Warehouse,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import type { DriverRoutePlan } from '../aplikacija/vidoviIRuti';

export interface RouteActivityLogEntry {
  id: string;
  dateKey: string; // YYYY-MM-DD
  username: string;
  role: 'driver' | 'commercialist' | 'warehouse';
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
  buttonOutcome?: 'completed_order' | 'passed_no_order' | 'not_passed';
  reasonLabel?: string;
  privateAdminNote?: string;
  oldLocation?: string;
  newLocation?: string;
  locationChangedAt?: string;
}

interface AdminRouteReportsProps {
  stores?: StoreRecord[];
  driverRoutes?: DriverRoutePlan[];
  activityLogs?: RouteActivityLogEntry[];
  users?: Array<{ username: string; name?: string; role?: string }>;
}

type RoleFilter =
  | 'all_drivers'
  | 'all_commercialists'
  | 'all_warehouse'
  | 'specific_user';

type ReportRole = 'driver' | 'commercialist' | 'warehouse';

const WORKDAY_HOURS = 8;
const WORKDAY_MINUTES = WORKDAY_HOURS * 60;

interface EnrichedStopRow {
  id: string;
  dateKey: string;
  username: string;
  role: ReportRole;
  placeLabel: string;
  storeCode: string;
  isOnPlannedRoute: boolean;
  durationMinutes: number;
  distanceKm: number;
  arrivedAt: string;
  departedAt: string;
  coordsText: string;
  status: string;
  buttonOutcome?: 'completed_order' | 'passed_no_order' | 'not_passed';
  reasonLabel?: string;
  privateAdminNote?: string;
  hasGpsProximity?: boolean;
}

interface LocationChangeRow {
  id: string;
  dateKey: string;
  timeText: string;
  username: string;
  storeCode: string;
  storeName: string;
  oldLocation: string;
  newLocation: string;
}

interface DriverCompletedReportRow {
  id: string;
  dateKey: string;
  username: string;
  deliveredCount: number;
  totalCount: number;
  successPct: number;
  statusText: string;
  undeliveredDetails: string;
}

interface DriverLoadReportRow {
  id: string;
  dateKey: string;
  username: string;
  loadedCount: number;
  totalCount: number;
  loadPct: number;
  statusText: string;
  unloadedDetails: string;
}

interface ActiveEightHourSummary {
  activeMinutes: number;
  activeHours: number;
  pctOfEightHours: number;
  formattedHoursOfEight: string;
}

interface WarehouseMetricsSummary {
  loadedRoutesCount: number;
  totalRoutesCount: number;
  loadedRoutesPct: number;
  loadedStoresCount: number;
  totalRouteStoresCount: number;
  loadedStoresPct: number;
  byDriver: Array<{
    driverUsername: string;
    loadedCount: number;
    totalCount: number;
    pct: number;
  }>;
  unloadedReasonsList: string[];
}

interface UserSummaryRow {
  username: string;
  role: ReportRole;
  totalKm: number;
  estimatedDrivingMin: number;
  totalStopMin: number;
  stopsCount: number;
  plannedStopsCount: number;
  unplannedStopsCount: number;
  overThresholdCount: number;
  stops: EnrichedStopRow[];
  buttonTotalPlanned: number;
  buttonPassedCount: number;
  buttonPassedWithOrder: number;
  buttonPassedWithoutOrder: number;
  buttonNotPassedCount: number;
  buttonSuccessPct: number;
  gpsPassedCount: number;
  gpsSuccessPct: number;
  locationChanges: LocationChangeRow[];
  driverCompletedReports: DriverCompletedReportRow[];
  driverLoadReports: DriverLoadReportRow[];
  activeEightHour: ActiveEightHourSummary;
  warehouseMetrics: WarehouseMetricsSummary | null;
}

function normalizeReportRole(rawRole: unknown): ReportRole | null {
  const r = String(rawRole || '')
    .trim()
    .toLowerCase();
  if (r === 'driver' || r === 'vozac' || r === 'шофер') return 'driver';
  if (
    r === 'commercialist' ||
    r === 'komercijalist' ||
    r === 'комерцијалист'
  ) {
    return 'commercialist';
  }
  if (
    r === 'warehouse' ||
    r === 'magacin' ||
    r === 'магационер' ||
    r === 'магацин'
  ) {
    return 'warehouse';
  }
  return null;
}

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

function buildEightHourSummary(activeMinutes: number): ActiveEightHourSummary {
  const cleanMin = Math.max(0, Math.round(activeMinutes));
  const activeHours = Number((cleanMin / 60).toFixed(2));
  const pctOfEightHours = Number(
    Math.min(100, (cleanMin / WORKDAY_MINUTES) * 100).toFixed(1)
  );
  return {
    activeMinutes: cleanMin,
    activeHours,
    pctOfEightHours,
    formattedHoursOfEight: `${activeHours.toFixed(2)} од ${WORKDAY_HOURS} ч`,
  };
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

function extractStoreLatLng(st: any): { lat: number; lng: number } | null {
  if (!st) return null;
  if (typeof st.lat === 'number' && typeof st.lng === 'number') {
    return { lat: st.lat, lng: st.lng };
  }
  const raw = String(st.location || st.coords || st.coordinates || '').trim();
  const m = raw.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = Number.parseFloat(m[1]);
  const lng = Number.parseFloat(m[2]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  return { lat, lng };
}

function getStoreAssignedUsername(st: any): string {
  if (!st) return '';
  return String(
    st.commercialist ||
      st.commercialistUsername ||
      st.assignedTo ||
      st.ownerUsername ||
      st.username ||
      st.user ||
      st.driver ||
      ''
  ).trim();
}

function parseDayToWeekday(rawDay: unknown): number | null {
  const s = String(rawDay ?? '')
    .trim()
    .toLowerCase();
  if (!s) return null;

  if (
    s === '0' ||
    s === '7' ||
    s.startsWith('нед') ||
    s.startsWith('ned') ||
    s.startsWith('sun')
  ) {
    return 0;
  }
  if (
    s === '1' ||
    s.startsWith('пон') ||
    s.startsWith('pon') ||
    s.startsWith('mon')
  ) {
    return 1;
  }
  if (
    s === '2' ||
    s.startsWith('вто') ||
    s.startsWith('vto') ||
    s.startsWith('tue')
  ) {
    return 2;
  }
  if (
    s === '3' ||
    s.startsWith('сре') ||
    s.startsWith('sre') ||
    s.startsWith('wed')
  ) {
    return 3;
  }
  if (
    s === '4' ||
    s.startsWith('чет') ||
    s.startsWith('cet') ||
    s.startsWith('čet') ||
    s.startsWith('thu')
  ) {
    return 4;
  }
  if (
    s === '5' ||
    s.startsWith('пет') ||
    s.startsWith('pet') ||
    s.startsWith('fri')
  ) {
    return 5;
  }
  if (
    s === '6' ||
    s.startsWith('саб') ||
    s.startsWith('sab') ||
    s.startsWith('sat')
  ) {
    return 6;
  }
  return null;
}

function getWeekdaysInRange(minD: string, maxD: string): number[] {
  const start = new Date(`${minD}T12:00:00`);
  const end = new Date(`${maxD}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return [];
  }
  const days: number[] = [];
  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 366) {
    days.push(cursor.getDay());
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  return days;
}

function parseDriverCompletedReport(
  item: RouteActivityLogEntry
): DriverCompletedReportRow | null {
  const statusStr = String(item.status || '');
  if (item.role !== 'driver' || !statusStr.startsWith('Завршена рута:')) {
    return null;
  }

  const m = statusStr.match(
    /Завршена рута:\s*(\d+)\s*однесени од\s*(\d+)\s*\(([0-9.]+)%\)/i
  );
  const deliveredCount = m ? Number.parseInt(m[1], 10) : 0;
  const totalCount = m ? Number.parseInt(m[2], 10) : 0;
  const successPct = m
    ? Number.parseFloat(m[3])
    : totalCount > 0
    ? Number(((deliveredCount / totalCount) * 100).toFixed(1))
    : 100;

  return {
    id: item.id,
    dateKey: item.dateKey,
    username: item.username,
    deliveredCount,
    totalCount,
    successPct,
    statusText: statusStr,
    undeliveredDetails: String(item.reasonLabel || '').trim(),
  };
}

function parseDriverLoadReport(
  item: RouteActivityLogEntry
): DriverLoadReportRow | null {
  const statusStr = String(item.status || '');
  if (item.role !== 'driver' || !statusStr.startsWith('Успешен утовар:')) {
    return null;
  }

  const m = statusStr.match(
    /Успешен утовар:\s*(\d+)\s*од\s*(\d+)\s*\(([0-9.]+)%\)/i
  );
  const loadedCount = m ? Number.parseInt(m[1], 10) : 0;
  const totalCount = m ? Number.parseInt(m[2], 10) : 0;
  const loadPct = m
    ? Number.parseFloat(m[3])
    : totalCount > 0
    ? Number(((loadedCount / totalCount) * 100).toFixed(1))
    : 100;

  return {
    id: item.id,
    dateKey: item.dateKey,
    username: item.username,
    loadedCount,
    totalCount,
    loadPct,
    statusText: statusStr,
    unloadedDetails: String(item.reasonLabel || '').trim(),
  };
}

function isEightHourActivityLog(item: RouteActivityLogEntry): boolean {
  return (
    String(item.id || '').startsWith('active-8h-') ||
    String(item.status || '').startsWith('Активно користење:')
  );
}

export default function AdminRouteReports({
  stores = [],
  driverRoutes = [],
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
  const [detailModalUser, setDetailModalUser] = useState<string | null>(null);
  const [locationsModalUser, setLocationsModalUser] = useState<string | null>(
    null
  );

  const storeMap = useMemo(() => {
    const map = new Map<string, any>();
    (Array.isArray(stores) ? stores : []).forEach((s: any) => {
      if (s?.id) map.set(String(s.id), s);
    });
    return map;
  }, [stores]);

  const plannedStoreCountByUser = useMemo(() => {
    const counts = new Map<string, number>();
    const from = dateFrom || yesterday;
    const to = dateTo || from;
    const minD = from <= to ? from : to;
    const maxD = from <= to ? to : from;
    const weekdaysInPeriod = getWeekdaysInRange(minD, maxD);

    const storesByUserAndDay = new Map<string, Map<number | 'all', number>>();
    (Array.isArray(stores) ? stores : []).forEach((s: any) => {
      const owner = getStoreAssignedUsername(s);
      if (!owner) return;

      const parsedDay = parseDayToWeekday(s.day);
      const dayKey: number | 'all' = parsedDay !== null ? parsedDay : 'all';

      let userMap = storesByUserAndDay.get(owner);
      if (!userMap) {
        userMap = new Map<number | 'all', number>();
        storesByUserAndDay.set(owner, userMap);
      }
      userMap.set(dayKey, (userMap.get(dayKey) || 0) + 1);
    });

    storesByUserAndDay.forEach((dayMap, owner) => {
      if (weekdaysInPeriod.length === 0) {
        let sum = 0;
        dayMap.forEach((cnt) => {
          sum += cnt;
        });
        counts.set(owner, sum);
        return;
      }

      let totalForPeriod = 0;
      weekdaysInPeriod.forEach((wd) => {
        totalForPeriod += dayMap.get(wd) || 0;
      });

      const undatedCount = dayMap.get('all') || 0;
      if (undatedCount > 0) {
        totalForPeriod += undatedCount * weekdaysInPeriod.length;
      }

      counts.set(owner, totalForPeriod);
    });

    return counts;
  }, [stores, dateFrom, dateTo, yesterday]);

  const availableUsers = useMemo(() => {
    const map = new Map<string, { username: string; role: ReportRole }>();
    (Array.isArray(users) ? users : []).forEach((u) => {
      const normRole = normalizeReportRole(u?.role);
      if (u?.username && normRole) {
        map.set(u.username, {
          username: u.username,
          role: normRole,
        });
      }
    });
    (Array.isArray(activityLogs) ? activityLogs : []).forEach((log) => {
      const normRole = normalizeReportRole(log?.role);
      if (log?.username && normRole && !map.has(log.username)) {
        map.set(log.username, {
          username: log.username,
          role: normRole,
        });
      }
    });
    (Array.isArray(stores) ? stores : []).forEach((s: any) => {
      const owner = getStoreAssignedUsername(s);
      if (owner && !map.has(owner)) {
        map.set(owner, {
          username: owner,
          role: 'commercialist',
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.username.localeCompare(b.username)
    );
  }, [users, activityLogs, stores]);

  const usersForActiveRole = useMemo(() => {
    if (roleFilter === 'all_drivers') {
      return availableUsers.filter((u) => u.role === 'driver');
    }
    if (roleFilter === 'all_commercialists') {
      return availableUsers.filter((u) => u.role === 'commercialist');
    }
    if (roleFilter === 'all_warehouse') {
      return availableUsers.filter((u) => u.role === 'warehouse');
    }
    return availableUsers;
  }, [availableUsers, roleFilter]);

  const effectiveThreshold = useMemo(() => {
    const parsed = Number.parseInt(customMinInput, 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
    return minStopMinutes;
  }, [customMinInput, minStopMinutes]);

  const filteredRawLogs = useMemo(() => {
    const raw = Array.isArray(activityLogs) ? activityLogs : [];
    const from = dateFrom || yesterday;
    const to = dateTo || from;
    const minD = from <= to ? from : to;
    const maxD = from <= to ? to : from;

    return raw.filter((entry) => {
      if (!entry?.dateKey) return false;
      if (entry.dateKey < minD || entry.dateKey > maxD) return false;

      const normRole = normalizeReportRole(entry.role);
      if (roleFilter === 'all_drivers' && normRole !== 'driver') {
        return false;
      }
      if (
        roleFilter === 'all_commercialists' &&
        normRole !== 'commercialist'
      ) {
        return false;
      }
      if (roleFilter === 'all_warehouse' && normRole !== 'warehouse') {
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
  }, [activityLogs, dateFrom, dateTo, yesterday, roleFilter, selectedUser]);

  const activeMinutesByUser = useMemo(() => {
    const map = new Map<string, number>();
    filteredRawLogs.forEach((item) => {
      if (!isEightHourActivityLog(item)) return;
      const mins = Math.max(0, Number(item.durationMinutes || 0));
      map.set(item.username, (map.get(item.username) || 0) + mins);
    });
    return map;
  }, [filteredRawLogs]);

  const driverReportsByUser = useMemo(() => {
    const map = new Map<string, DriverCompletedReportRow[]>();
    filteredRawLogs.forEach((item) => {
      const parsed = parseDriverCompletedReport(item);
      if (!parsed) return;
      const list = map.get(parsed.username) || [];
      list.push(parsed);
      map.set(parsed.username, list);
    });
    return map;
  }, [filteredRawLogs]);

  const driverLoadReportsByUser = useMemo(() => {
    const map = new Map<string, DriverLoadReportRow[]>();
    filteredRawLogs.forEach((item) => {
      const parsed = parseDriverLoadReport(item);
      if (!parsed) return;
      const list = map.get(parsed.username) || [];
      list.push(parsed);
      map.set(parsed.username, list);
    });
    return map;
  }, [filteredRawLogs]);

  const warehouseMetrics = useMemo<WarehouseMetricsSummary>(() => {
    const routesList = Array.isArray(driverRoutes)
      ? driverRoutes.filter((r) => Array.isArray(r.stops) && r.stops.length > 0)
      : [];

    const totalRoutesCount = routesList.length;
    let loadedRoutesCount = 0;
    let totalRouteStoresCount = 0;
    let loadedStoresCount = 0;
    const unloadedReasonsList: string[] = [];

    const perDriverMap = new Map<
      string,
      { loadedCount: number; totalCount: number }
    >();

    routesList.forEach((plan) => {
      const dName = String(plan.driverUsername || 'Шофер').trim();
      const stops = plan.stops || [];
      const rTotal = stops.length;
      const rLoaded = stops.filter(
        (s) => s.warehouseStatus === 'loaded'
      ).length;
      const isRouteLoaded =
        plan.fullRouteLoaded === true || (rTotal > 0 && rLoaded === rTotal);

      if (isRouteLoaded) {
        loadedRoutesCount += 1;
      }

      totalRouteStoresCount += rTotal;
      loadedStoresCount += rLoaded;

      const currDriver = perDriverMap.get(dName) || {
        loadedCount: 0,
        totalCount: 0,
      };
      currDriver.totalCount += rTotal;
      currDriver.loadedCount += rLoaded;
      perDriverMap.set(dName, currDriver);

      stops.forEach((st) => {
        if (st.warehouseStatus === 'unloaded') {
          const stRec: any = storeMap.get(String(st.storeId));
          const label = `[${stRec?.code || '—'}] ${stRec?.name || 'Дуќан'}`;
          const reason = st.unloadedReason || 'Нетоварено';
          const note = st.unloadedNote ? ` (${st.unloadedNote})` : '';
          unloadedReasonsList.push(`${label} — ${reason}${note}`);
        }
      });
    });

    const loadedRoutesPct =
      totalRoutesCount > 0
        ? Number(((loadedRoutesCount / totalRoutesCount) * 100).toFixed(1))
        : 0;
    const loadedStoresPct =
      totalRouteStoresCount > 0
        ? Number(((loadedStoresCount / totalRouteStoresCount) * 100).toFixed(1))
        : 0;

    const byDriver = Array.from(perDriverMap.entries())
      .map(([driverUsername, stats]) => ({
        driverUsername,
        loadedCount: stats.loadedCount,
        totalCount: stats.totalCount,
        pct:
          stats.totalCount > 0
            ? Number(((stats.loadedCount / stats.totalCount) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => a.driverUsername.localeCompare(b.driverUsername));

    return {
      loadedRoutesCount,
      totalRoutesCount,
      loadedRoutesPct,
      loadedStoresCount,
      totalRouteStoresCount,
      loadedStoresPct,
      byDriver,
      unloadedReasonsList,
    };
  }, [driverRoutes, storeMap]);

  const locationChangesByUser = useMemo(() => {
    const map = new Map<string, LocationChangeRow[]>();

    filteredRawLogs.forEach((item) => {
      const isLocChange =
        item.status === 'Ажурирана локација' ||
        Boolean(item.oldLocation && item.newLocation);
      if (!isLocChange) return;

      const dt = item.locationChangedAt
        ? new Date(item.locationChangedAt)
        : null;
      const timeText =
        dt && !Number.isNaN(dt.getTime())
          ? dt.toLocaleTimeString('mk-MK', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : item.arrivedAt || '—';

      const row: LocationChangeRow = {
        id: item.id,
        dateKey: item.dateKey,
        timeText,
        username: item.username,
        storeCode: item.storeCode || '—',
        storeName: item.storeName || 'Дуќан',
        oldLocation: item.oldLocation || 'Нема стара локација',
        newLocation: item.newLocation || 'Нема нова локација',
      };

      const list = map.get(item.username) || [];
      list.push(row);
      map.set(item.username, list);
    });

    return map;
  }, [filteredRawLogs]);

  const normalizedLogs = useMemo(() => {
    const regularLogs = filteredRawLogs.filter(
      (item) =>
        item.status !== 'Ажурирана локација' &&
        !(item.oldLocation && item.newLocation) &&
        !String(item.status || '').startsWith('Завршена рута:') &&
        !String(item.status || '').startsWith('Успешен утовар:') &&
        !isEightHourActivityLog(item)
    );

    const grouped = new Map<string, RouteActivityLogEntry[]>();
    regularLogs.forEach((item) => {
      const key = `${item.dateKey}|${item.username}`;
      const list = grouped.get(key) || [];
      list.push(item);
      grouped.set(key, list);
    });

    const enriched: EnrichedStopRow[] = [];

    grouped.forEach((items) => {
      let prevCoords: { lat: number; lng: number } | null = null;
      items.forEach((item, idx) => {
        const linkedStore = item.storeId
          ? storeMap.get(String(item.storeId))
          : null;
        const hasCoords =
          typeof item.lat === 'number' && typeof item.lng === 'number';
        const currCoords = hasCoords
          ? { lat: item.lat!, lng: item.lng! }
          : null;

        let legKm =
          typeof item.legDistanceKm === 'number' ? item.legDistanceKm : 0;
        if (!legKm && prevCoords && currCoords) {
          legKm = calcDistanceKm(prevCoords, currCoords);
        }
        if (currCoords) {
          prevCoords = currCoords;
        }

        const storeCoords = extractStoreLatLng(linkedStore);
        const hasGpsProximity =
          currCoords && storeCoords
            ? calcDistanceKm(currCoords, storeCoords) <= 0.25
            : Boolean(currCoords && (item.durationMinutes || 0) > 0);

        const isPlanned =
          typeof item.isOnPlannedRoute === 'boolean'
            ? item.isOnPlannedRoute
            : Boolean(linkedStore || item.storeId);

        const placeName =
          item.storeName ||
          linkedStore?.name ||
          (isPlanned
            ? `Точка #${idx + 1}`
            : 'Необележано место (надвор од рута)');

        const code = item.storeCode || linkedStore?.code || '—';
        const dur = Math.max(0, Number(item.durationMinutes || 0));
        const normRole = normalizeReportRole(item.role) || 'driver';

        enriched.push({
          id: item.id || `${item.dateKey}-${item.username}-${idx}`,
          dateKey: item.dateKey,
          username: item.username,
          role: normRole,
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
          buttonOutcome: item.buttonOutcome,
          reasonLabel: item.reasonLabel,
          privateAdminNote: item.privateAdminNote,
          hasGpsProximity,
        });
      });
    });

    return enriched;
  }, [filteredRawLogs, storeMap]);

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

  const userSummaries = useMemo<UserSummaryRow[]>(() => {
    const byUser = new Map<string, UserSummaryRow>();

    const createBaseUserSummary = (
      username: string,
      role: ReportRole
    ): UserSummaryRow => {
      const locChanges = locationChangesByUser.get(username) || [];
      const driverReports = driverReportsByUser.get(username) || [];
      const loadReports = driverLoadReportsByUser.get(username) || [];
      const assignedStoresCount =
        role === 'commercialist' ? plannedStoreCountByUser.get(username) || 0 : 0;
      const activeMins = activeMinutesByUser.get(username) || 0;

      return {
        username,
        role,
        totalKm: 0,
        estimatedDrivingMin: 0,
        totalStopMin: 0,
        stopsCount: 0,
        plannedStopsCount: 0,
        unplannedStopsCount: 0,
        overThresholdCount: 0,
        stops: [],
        buttonTotalPlanned: assignedStoresCount,
        buttonPassedCount: 0,
        buttonPassedWithOrder: 0,
        buttonPassedWithoutOrder: 0,
        buttonNotPassedCount: assignedStoresCount,
        buttonSuccessPct: 0,
        gpsPassedCount: 0,
        gpsSuccessPct: 0,
        locationChanges: locChanges,
        driverCompletedReports: driverReports,
        driverLoadReports: loadReports,
        activeEightHour: buildEightHourSummary(activeMins),
        warehouseMetrics: role === 'warehouse' ? warehouseMetrics : null,
      };
    };

    availableUsers.forEach((u) => {
      if (roleFilter === 'all_drivers' && u.role !== 'driver') return;
      if (roleFilter === 'all_commercialists' && u.role !== 'commercialist')
        return;
      if (roleFilter === 'all_warehouse' && u.role !== 'warehouse') return;
      if (roleFilter === 'specific_user') {
        if (!selectedUser || u.username !== selectedUser) return;
      }

      byUser.set(u.username, createBaseUserSummary(u.username, u.role));
    });

    displayedRows.forEach((row) => {
      const existing =
        byUser.get(row.username) ||
        createBaseUserSummary(row.username, row.role);

      existing.totalKm = Number((existing.totalKm + row.distanceKm).toFixed(1));
      existing.totalStopMin += row.durationMinutes;
      existing.stopsCount += 1;
      if (row.isOnPlannedRoute) {
        existing.plannedStopsCount += 1;

        if (row.buttonOutcome === 'completed_order') {
          existing.buttonPassedWithOrder += 1;
          existing.buttonPassedCount += 1;
        } else if (row.buttonOutcome === 'passed_no_order') {
          existing.buttonPassedWithoutOrder += 1;
          existing.buttonPassedCount += 1;
        }

        if (row.hasGpsProximity) {
          existing.gpsPassedCount += 1;
        }
      } else {
        existing.unplannedStopsCount += 1;
      }

      if (effectiveThreshold > 0 && row.durationMinutes > effectiveThreshold) {
        existing.overThresholdCount += 1;
      }
      existing.stops.push(row);
      byUser.set(row.username, existing);
    });

    return Array.from(byUser.values())
      .map((item) => {
        const totalPlanned =
          item.role === 'commercialist'
            ? Math.max(
                plannedStoreCountByUser.get(item.username) || 0,
                item.buttonPassedCount,
                item.plannedStopsCount
              )
            : 0;
        const notPassed =
          item.role === 'commercialist'
            ? Math.max(0, totalPlanned - item.buttonPassedCount)
            : 0;
        const denom = Math.max(1, totalPlanned);
        const buttonSuccessPct =
          totalPlanned > 0
            ? Number(((item.buttonPassedCount / denom) * 100).toFixed(1))
            : 0;
        const gpsSuccessPct =
          totalPlanned > 0
            ? Number(((item.gpsPassedCount / denom) * 100).toFixed(1))
            : 0;

        return {
          ...item,
          buttonTotalPlanned: totalPlanned,
          buttonNotPassedCount: notPassed,
          estimatedDrivingMin:
            item.totalKm > 0 ? Math.round((item.totalKm / 40) * 60) : 0,
          buttonSuccessPct,
          gpsSuccessPct,
        };
      })
      .sort((a, b) => a.username.localeCompare(b.username));
  }, [
    availableUsers,
    roleFilter,
    selectedUser,
    displayedRows,
    effectiveThreshold,
    locationChangesByUser,
    driverReportsByUser,
    driverLoadReportsByUser,
    plannedStoreCountByUser,
    activeMinutesByUser,
    warehouseMetrics,
  ]);

  const activeModalUserSummary = useMemo(() => {
    if (!detailModalUser) return null;
    return (
      userSummaries.find((u) => u.username === detailModalUser) || null
    );
  }, [detailModalUser, userSummaries]);

  const activeLocationsModalUser = useMemo(() => {
    if (!locationsModalUser) return null;
    return (
      userSummaries.find((u) => u.username === locationsModalUser) || null
    );
  }, [locationsModalUser, userSummaries]);

  const summary = useMemo(() => {
    const totalKm = displayedRows.reduce((acc, r) => acc + r.distanceKm, 0);
    const totalStopMin = displayedRows.reduce(
      (acc, r) => acc + r.durationMinutes,
      0
    );
    const estimatedDrivingMin =
      totalKm > 0 ? Math.round((totalKm / 40) * 60) : 0;
    const unplannedCount = displayedRows.filter(
      (r) => !r.isOnPlannedRoute
    ).length;
    const plannedCount = displayedRows.filter((r) => r.isOnPlannedRoute).length;
    const overThresholdCount =
      effectiveThreshold > 0
        ? displayedRows.filter((r) => r.durationMinutes > effectiveThreshold)
            .length
        : 0;
    const totalLocChanges = Array.from(locationChangesByUser.values()).reduce(
      (acc, list) => acc + list.length,
      0
    );

    return {
      totalKm: Number(totalKm.toFixed(1)),
      estimatedDrivingMin,
      totalStopMin,
      totalStops: displayedRows.length,
      plannedCount,
      unplannedCount,
      overThresholdCount,
      totalLocChanges,
    };
  }, [displayedRows, effectiveThreshold, locationChangesByUser]);

  const roleLabelMk = (r: ReportRole) =>
    r === 'driver'
      ? 'Шофер'
      : r === 'warehouse'
      ? 'Магационер'
      : 'Комерцијалист';

  const handleExportCsvForExcel = () => {
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      const clean = s.replace(/"/g, '""');
      return `"${clean}"`;
    };

    const summaryHeaders = [
      'Корисник',
      'Улога',
      'Активно од 8ч',
      'Активно % (8ч)',
      'Поминато (km)',
      'Застанати точки',
      'Во рута',
      'Надвор од рута',
      'Копчиња поминати',
      'Копчиња %',
      'GPS поминати',
      'GPS %',
      'Сменети локации',
      'Време возење (мин)',
      'Стоење во место (мин)',
    ];

    const detailHeaders = [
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
      'Останато / Забелешки',
    ];

    const lines = [
      `"ЗБИРЕН ПРЕГЛЕД ПО КОРИСНИК (${dateFrom || yesterday} - ${dateTo || yesterday})"`,
      summaryHeaders.map(escapeCsv).join(';'),
      ...userSummaries.map((u) =>
        [
          u.username,
          roleLabelMk(u.role),
          u.activeEightHour.formattedHoursOfEight,
          `${u.activeEightHour.pctOfEightHours}%`,
          u.totalKm,
          u.stopsCount,
          u.plannedStopsCount,
          u.unplannedStopsCount,
          `${u.buttonPassedCount}/${u.buttonTotalPlanned}`,
          `${u.buttonSuccessPct}%`,
          `${u.gpsPassedCount}/${u.buttonTotalPlanned}`,
          `${u.gpsSuccessPct}%`,
          u.locationChanges.length,
          u.estimatedDrivingMin,
          u.totalStopMin,
        ]
          .map(escapeCsv)
          .join(';')
      ),
      '',
      '"ПОДЕТАЛНО ПО ТОЧКИ И ЗАДРЖУВАЊА"',
      detailHeaders.map(escapeCsv).join(';'),
      ...displayedRows.map((r) =>
        [
          r.dateKey,
          r.username,
          roleLabelMk(r.role),
          r.storeCode,
          r.placeLabel,
          r.isOnPlannedRoute ? 'Во рута' : 'Надвор од рута',
          r.arrivedAt,
          r.departedAt,
          r.durationMinutes,
          r.distanceKm,
          r.coordsText,
          r.status,
          r.reasonLabel || r.privateAdminNote || '',
        ]
          .map(escapeCsv)
          .join(';')
      ),
    ];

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
      {/* Горна лента: Брзи копчиња за улога + Корисник + Филтри + Експорт во Excel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Извештаи за рути, утовар, магацин и активно време (8 ч)
            </h2>
            <p className="text-xs text-slate-500">
              По дифолт прикажува вчерашен ден ({yesterday}). Поддржува брз избор
              на улога и корисник, активно користење од 8 часа и извоз за Excel.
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

        {/* Брзи копчиња за улога + брзо пополнување на корисник */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setRoleFilter('all_drivers');
                setSelectedUser('');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${
                roleFilter === 'all_drivers'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              Сите шофери
            </button>

            <button
              type="button"
              onClick={() => {
                setRoleFilter('all_commercialists');
                setSelectedUser('');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${
                roleFilter === 'all_commercialists'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              Сите комерцијалисти
            </button>

            <button
              type="button"
              onClick={() => {
                setRoleFilter('all_warehouse');
                setSelectedUser('');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${
                roleFilter === 'all_warehouse'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              Сите магационери
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-600">
              Корисник:
            </span>
            <select
              value={roleFilter === 'specific_user' ? selectedUser : ''}
              onChange={(e) => {
                const chosen = e.target.value;
                if (chosen) {
                  setSelectedUser(chosen);
                  setRoleFilter('specific_user');
                } else {
                  setSelectedUser('');
                  setRoleFilter('all_drivers');
                }
              }}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold bg-slate-50 text-slate-900 min-w-[190px]"
            >
              <option value="">-- Избери корисник --</option>
              {usersForActiveRole.map((u) => (
                <option key={u.username} value={u.username}>
                  {u.username} ({roleLabelMk(u.role)})
                </option>
              ))}
            </select>
            {roleFilter === 'specific_user' && selectedUser && (
              <button
                type="button"
                onClick={() => {
                  setSelectedUser('');
                  setRoleFilter('all_drivers');
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Исчисти
              </button>
            )}
          </div>
        </div>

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

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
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
            Вкупно помината рута
          </div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {summary.totalKm} km
          </div>
          <div className="text-[11px] text-slate-500">
            Возење: ~{formatMinutesToDuration(summary.estimatedDrivingMin)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <Clock className="w-3.5 h-3.5 text-indigo-600" />
            Вкупно стоење во место
          </div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {formatMinutesToDuration(summary.totalStopMin)}
          </div>
          <div className="text-[11px] text-slate-500">
            Застанати точки: {summary.totalStops}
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
            {effectiveThreshold > 0 ? 'Над избран праг' : 'Сменети локации'}
          </div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {effectiveThreshold > 0
              ? summary.overThresholdCount
              : summary.totalLocChanges}
          </div>
          <div className="text-[11px] text-slate-500">
            {effectiveThreshold > 0
              ? `Задржувања над ${effectiveThreshold} мин`
              : 'Во избраниот период'}
          </div>
        </div>
      </div>

      {/* Преглед по корисник */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-slate-800 inline-flex items-center gap-1.5">
            <Users className="w-4 h-4 text-indigo-600" />
            Преглед по корисник ({userSummaries.length})
          </div>
        </div>

        {userSummaries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center space-y-1">
            <div className="text-sm font-bold text-slate-700">
              Нема корисници за избраниот филтер.
            </div>
            <div className="text-xs text-slate-500">
              Провери го изборот на улога/корисник или датумскиот опсег.
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {userSummaries.map((u) => {
              const totalDriverDelivered = u.driverCompletedReports.reduce(
                (acc, r) => acc + r.deliveredCount,
                0
              );
              const totalDriverRouteStops = u.driverCompletedReports.reduce(
                (acc, r) => acc + r.totalCount,
                0
              );
              const driverRoutePct =
                totalDriverRouteStops > 0
                  ? Number(
                      (
                        (totalDriverDelivered / totalDriverRouteStops) *
                        100
                      ).toFixed(1)
                    )
                  : 0;

              const totalDriverLoaded = u.driverLoadReports.reduce(
                (acc, r) => acc + r.loadedCount,
                0
              );
              const totalDriverLoadStops = u.driverLoadReports.reduce(
                (acc, r) => acc + r.totalCount,
                0
              );
              const driverLoadPct =
                totalDriverLoadStops > 0
                  ? Number(
                      ((totalDriverLoaded / totalDriverLoadStops) * 100).toFixed(
                        1
                      )
                    )
                  : 0;

              return (
                <div
                  key={u.username}
                  className="p-3 bg-white hover:bg-slate-50/70 transition space-y-2.5"
                >
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div className="min-w-[175px]">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">
                          {u.username}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                            u.role === 'driver'
                              ? 'bg-blue-100 text-blue-800'
                              : u.role === 'warehouse'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {roleLabelMk(u.role)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Период: {dateFrom || yesterday} – {dateTo || yesterday}
                      </div>
                      <div className="text-[11px] font-bold text-indigo-900 mt-1 inline-flex items-center gap-1 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-md">
                        <Activity className="w-3 h-3 text-indigo-700" />
                        Активно: {u.activeEightHour.formattedHoursOfEight} (
                        {u.activeEightHour.pctOfEightHours}%)
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1">
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
                        <div className="text-[10px] font-bold text-slate-500">
                          Поминати km
                        </div>
                        <div className="text-xs font-extrabold text-slate-900">
                          {u.totalKm} km
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
                        <div className="text-[10px] font-bold text-slate-500">
                          Застанати точки
                        </div>
                        <div className="text-xs font-extrabold text-slate-900">
                          {u.stopsCount}{' '}
                          <span className="text-[10px] font-semibold text-slate-500">
                            ({u.plannedStopsCount} рута /{' '}
                            <span className="text-amber-700">
                              {u.unplannedStopsCount} надвор
                            </span>
                            )
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
                        <div className="text-[10px] font-bold text-slate-500">
                          Време возење
                        </div>
                        <div className="text-xs font-extrabold text-slate-900">
                          {formatMinutesToDuration(u.estimatedDrivingMin)}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
                        <div className="text-[10px] font-bold text-slate-500">
                          Стоење во место
                        </div>
                        <div className="text-xs font-extrabold text-slate-900">
                          {formatMinutesToDuration(u.totalStopMin)}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 flex flex-wrap items-center justify-end gap-1.5">
                      {u.role === 'commercialist' && (
                        <button
                          type="button"
                          onClick={() => setLocationsModalUser(u.username)}
                          className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-xs font-extrabold inline-flex items-center gap-1"
                        >
                          <MapPin className="w-3.5 h-3.5 text-amber-700" />
                          Локации ({u.locationChanges.length}) • Подетално
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setDetailModalUser(u.username)}
                        className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Подетално ({u.stops.length})
                      </button>
                    </div>
                  </div>

                  {/* ШОФЕР: Товарени рути + Завршени рути + Забелешки */}
                  {u.role === 'driver' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-extrabold text-amber-950">
                          <span>Товарени рути</span>
                          <span>
                            {totalDriverLoaded} од {totalDriverLoadStops} (
                            {driverLoadPct}%)
                          </span>
                        </div>
                        {u.driverLoadReports.length === 0 ? (
                          <div className="text-[11px] text-slate-600">
                            Нема запишани извештаи за утовар.
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {u.driverLoadReports.map((rep) => (
                              <div
                                key={rep.id}
                                className="text-xs text-slate-800 bg-white rounded-lg border border-amber-100 px-2.5 py-1.5"
                              >
                                <div className="font-extrabold text-slate-900">
                                  {rep.dateKey} — Утоварено:{' '}
                                  <span className="text-emerald-700">
                                    {rep.loadedCount} од {rep.totalCount}
                                  </span>{' '}
                                  • <b>{rep.loadPct}%</b>
                                </div>
                                {rep.unloadedDetails && (
                                  <div className="text-[11px] text-rose-800 mt-0.5">
                                    {rep.unloadedDetails}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-extrabold text-blue-950">
                          <span>Завршени рути</span>
                          <span>
                            {totalDriverDelivered} од {totalDriverRouteStops} (
                            {driverRoutePct}%)
                          </span>
                        </div>
                        {u.driverCompletedReports.length === 0 ? (
                          <div className="text-[11px] text-slate-600">
                            Нема запишани завршени рути.
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {u.driverCompletedReports.map((rep) => (
                              <div
                                key={rep.id}
                                className="text-xs text-slate-800 bg-white rounded-lg border border-blue-100 px-2.5 py-1.5"
                              >
                                <div className="font-extrabold text-slate-900">
                                  {rep.dateKey} — Однесени:{' '}
                                  <span className="text-emerald-700">
                                    {rep.deliveredCount} од {rep.totalCount}
                                  </span>{' '}
                                  • <b>{rep.successPct}%</b>
                                </div>
                                {rep.undeliveredDetails && (
                                  <div className="text-[11px] text-rose-800 mt-0.5">
                                    {rep.undeliveredDetails}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* МАГАЦИОНЕР: Утоварени рути, дуќани по рута/ден, по шофер и активно време 8ч */}
                  {u.role === 'warehouse' && u.warehouseMetrics && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-amber-950">
                        <span className="inline-flex items-center gap-1">
                          <Warehouse className="w-3.5 h-3.5 text-amber-800" />
                          Извештај за магацин
                        </span>
                        <span>
                          Активно од 8ч: {u.activeEightHour.formattedHoursOfEight}{' '}
                          ({u.activeEightHour.pctOfEightHours}%)
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="bg-white rounded-lg border border-amber-100 px-2.5 py-1.5">
                          <div className="text-[10px] font-bold text-slate-500">
                            Утоварени рути
                          </div>
                          <div className="font-extrabold text-slate-900">
                            {u.warehouseMetrics.loadedRoutesCount} од{' '}
                            {u.warehouseMetrics.totalRoutesCount} (
                            {u.warehouseMetrics.loadedRoutesPct}%)
                          </div>
                        </div>

                        <div className="bg-white rounded-lg border border-amber-100 px-2.5 py-1.5">
                          <div className="text-[10px] font-bold text-slate-500">
                            Товарени дуќани по рута / ден
                          </div>
                          <div className="font-extrabold text-slate-900">
                            {u.warehouseMetrics.loadedStoresCount} од{' '}
                            {u.warehouseMetrics.totalRouteStoresCount} (
                            {u.warehouseMetrics.loadedStoresPct}%)
                          </div>
                        </div>
                      </div>

                      {u.warehouseMetrics.byDriver.length > 0 && (
                        <div className="bg-white rounded-lg border border-amber-100 p-2 space-y-1">
                          <div className="text-[11px] font-extrabold text-slate-800">
                            По шофер (товарени дуќани):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {u.warehouseMetrics.byDriver.map((d) => (
                              <span
                                key={d.driverUsername}
                                className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-800"
                              >
                                {d.driverUsername}: {d.loadedCount} од{' '}
                                {d.totalCount} ({d.pct}%)
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {u.warehouseMetrics.unloadedReasonsList.length > 0 && (
                        <div className="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                          <b>Нетоварени причини:</b>{' '}
                          {u.warehouseMetrics.unloadedReasonsList.join(' | ')}
                        </div>
                      )}
                    </div>
                  )}

                  {/* КОМЕРЦИЈАЛИСТ: Двоен извештај */}
                  {u.role === 'commercialist' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5 space-y-1">
                        <div className="flex items-center justify-between text-xs font-extrabold text-emerald-950">
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                            Извештај 1 — Копчиња (Зелено / Црвено)
                          </span>
                          <span>
                            {u.buttonPassedCount} од {u.buttonTotalPlanned} (
                            {u.buttonSuccessPct}%)
                          </span>
                        </div>
                        <div className="text-[11px] text-emerald-900">
                          Со нарачка (зелено): <b>{u.buttonPassedWithOrder}</b>{' '}
                          • Без нарачка со причина:{' '}
                          <b>{u.buttonPassedWithoutOrder}</b> • Непоминати:{' '}
                          <b>{u.buttonNotPassedCount}</b>
                        </div>
                      </div>

                      <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-2.5 space-y-1">
                        <div className="flex items-center justify-between text-xs font-extrabold text-blue-950">
                          <span className="inline-flex items-center gap-1">
                            <LocateFixed className="w-3.5 h-3.5 text-blue-700" />
                            Извештај 2 — Посета по GPS
                          </span>
                          <span>
                            {u.gpsPassedCount} од {u.buttonTotalPlanned} (
                            {u.gpsSuccessPct}%)
                          </span>
                        </div>
                        <div className="text-[11px] text-blue-900">
                          Потврдено GPS присуство на локација во однос на
                          дуќаните за периодот.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Модал Подетално за сменети локации */}
      {activeLocationsModalUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 md:p-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-amber-50/70">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Сменети локации: {activeLocationsModalUser.username} (
                  {activeLocationsModalUser.locationChanges.length})
                </h3>
                <p className="text-xs text-slate-600">
                  Период: {dateFrom || yesterday} – {dateTo || yesterday}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLocationsModalUser(null)}
                className="p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2">
              {activeLocationsModalUser.locationChanges.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-600">
                  Нема евидентирани сменети локации за избраниот период.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {activeLocationsModalUser.locationChanges.map((loc) => (
                    <div
                      key={loc.id}
                      className="p-3 bg-white space-y-1 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold text-slate-900">
                          [{loc.storeCode}] {loc.storeName}
                        </span>
                        <span className="text-[11px] font-bold text-slate-600">
                          Датум: <b>{loc.dateKey}</b> • Време:{' '}
                          <b>{loc.timeText}</b>
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Стара локација: <b>{loc.oldLocation}</b>
                      </div>
                      <div className="text-[11px] text-emerald-800">
                        Нова локација: <b>{loc.newLocation}</b>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setLocationsModalUser(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold"
              >
                Затвори
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Прозорец (Модал) Подетално за избран корисник */}
      {activeModalUserSummary && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 md:p-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-extrabold text-slate-900">
                    Подетално по точки: {activeModalUserSummary.username}
                  </h3>
                  <span
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                      activeModalUserSummary.role === 'driver'
                        ? 'bg-blue-100 text-blue-800'
                        : activeModalUserSummary.role === 'warehouse'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {roleLabelMk(activeModalUserSummary.role)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Период: {dateFrom || yesterday} – {dateTo || yesterday} •
                  Активно:{' '}
                  <b>
                    {activeModalUserSummary.activeEightHour.formattedHoursOfEight}
                  </b>{' '}
                  • <b>{activeModalUserSummary.totalKm} km</b> • Возење:{' '}
                  <b>
                    {formatMinutesToDuration(
                      activeModalUserSummary.estimatedDrivingMin
                    )}
                  </b>{' '}
                  • Стоење:{' '}
                  <b>
                    {formatMinutesToDuration(
                      activeModalUserSummary.totalStopMin
                    )}
                  </b>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setDetailModalUser(null)}
                className="p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700"
                title="Затвори"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2">
              {activeModalUserSummary.stops.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-600">
                  Нема запишани точки за овој корисник со тековните филтри.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {activeModalUserSummary.stops.map((stop, index) => (
                    <div
                      key={stop.id}
                      className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                        !stop.isOnPlannedRoute ? 'bg-amber-50/60' : 'bg-white'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-slate-200 text-slate-800">
                            #{index + 1}
                          </span>
                          <span className="text-xs font-extrabold text-slate-900">
                            {stop.placeLabel}
                          </span>
                          {stop.storeCode !== '—' && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                              {stop.storeCode}
                            </span>
                          )}
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800">
                            {stop.status}
                          </span>
                        </div>

                        {stop.reasonLabel && (
                          <div className="text-[11px] font-bold text-rose-800">
                            Причина / Забелешка: {stop.reasonLabel}
                          </div>
                        )}

                        {stop.privateAdminNote && (
                          <div className="text-[11px] font-bold text-amber-900">
                            Останато (само извештај): {stop.privateAdminNote}
                          </div>
                        )}

                        <div className="text-[11px] text-slate-600">
                          Датум: <b>{stop.dateKey}</b> • Време:{' '}
                          <b>
                            {stop.arrivedAt} – {stop.departedAt}
                          </b>{' '}
                          • GPS: {stop.coordsText}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-extrabold ${
                            effectiveThreshold > 0 &&
                            stop.durationMinutes > effectiveThreshold
                              ? 'text-rose-700'
                              : 'text-slate-900'
                          }`}
                        >
                          Стоење: {stop.durationMinutes} мин
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Растојание: {stop.distanceKm} km
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setDetailModalUser(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold"
              >
                Затвори
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
