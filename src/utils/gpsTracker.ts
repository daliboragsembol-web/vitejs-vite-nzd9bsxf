import { getTodayDateKey } from '../App';
import type { RouteActivityLogEntry } from '../components/AdminRouteReports';
import { parseLatLng } from '../predlog-ruta/predlogRuta';

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function distanceKmBetween(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) *
      Math.cos(toRad(b.lat)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function formatTimeHHMM(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

export function startUserGpsTracking(params: {
  username: string;
  role: 'driver' | 'commercialist';
  plannedStores: any[];
  onRecordActivity: (entry: RouteActivityLogEntry) => void;
}): () => void {
  const { username, role, plannedStores, onRecordActivity } = params;

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return () => {};
  }

  let lastCoords: { lat: number; lng: number } | null = null;
  let lastProcessedTs = 0;
  let activeDateKey = getTodayDateKey();
  let driveFirstSeenTime = '';
  let accumulatedDriveKm = 0;

  let currentStopKey: string | null = null;
  let stopStartTs = 0;
  let stopLogId = '';
  let stopCoords: { lat: number; lng: number } | null = null;
  let stopStore: any | null = null;
  let stopIsPlanned = false;

  const findNearestStore = (pos: { lat: number; lng: number }) => {
    let bestStore: any = null;
    let bestKm = Infinity;
    for (const record of plannedStores) {
      const coords = parseLatLng(record);
      if (!coords) continue;
      const km = distanceKmBetween(pos, coords);
      if (km < bestKm) {
        bestKm = km;
        bestStore = record;
      }
    }
    if (bestStore && bestKm <= 0.15) {
      return { store: bestStore, distanceKm: bestKm };
    }
    return { store: null, distanceKm: bestKm };
  };

  const handlePosition = (position: GeolocationPosition) => {
    const now = Date.now();
    // Ограничи обработка на максимум еднаш на 10 секунди за да нема спам
    if (now - lastProcessedTs < 10000 && lastCoords) {
      return;
    }
    lastProcessedTs = now;

    const curr = {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
    };
    const dateKey = getTodayDateKey();

    if (dateKey !== activeDateKey) {
      activeDateKey = dateKey;
      driveFirstSeenTime = '';
      accumulatedDriveKm = 0;
      currentStopKey = null;
      stopStartTs = 0;
      stopLogId = '';
    }

    if (!lastCoords) {
      lastCoords = curr;
      const nearest = findNearestStore(curr);
      currentStopKey = nearest.store
        ? `store-${nearest.store.id}`
        : `unplanned-${curr.lat.toFixed(3)}-${curr.lng.toFixed(3)}`;
      stopStartTs = now;
      stopLogId = `stop-${username}-${dateKey}-${now}`;
      stopCoords = curr;
      stopStore = nearest.store;
      stopIsPlanned = Boolean(nearest.store);

      // Запиши почетна точка веднаш за да се види активност во извештајот
      onRecordActivity({
        id: `start-${username}-${dateKey}`,
        dateKey,
        username,
        role,
        storeId: nearest.store?.id ? String(nearest.store.id) : undefined,
        storeCode: nearest.store?.code ? String(nearest.store.code) : undefined,
        storeName: nearest.store
          ? nearest.store?.name || 'Дуќан од рута'
          : 'Почетна GPS точка',
        lat: curr.lat,
        lng: curr.lng,
        arrivedAt: formatTimeHHMM(now),
        departedAt: formatTimeHHMM(now),
        durationMinutes: 0,
        legDistanceKm: 0,
        isOnPlannedRoute: Boolean(nearest.store),
        status: 'Активен GPS',
      });
      return;
    }

    const movedKm = distanceKmBetween(lastCoords, curr);
    const isMoving = movedKm >= 0.04;

    if (isMoving) {
      if (currentStopKey && stopStartTs > 0 && stopLogId) {
        const durationMinutes = Math.max(
          0,
          Math.round((now - stopStartTs) / 60000)
        );
        if (durationMinutes >= 1) {
          onRecordActivity({
            id: stopLogId,
            dateKey,
            username,
            role,
            storeId: stopStore?.id ? String(stopStore.id) : undefined,
            storeCode: stopStore?.code ? String(stopStore.code) : undefined,
            storeName: stopIsPlanned
              ? stopStore?.name || 'Дуќан од рута'
              : 'Необележано место (надвор од рута)',
            lat: stopCoords?.lat,
            lng: stopCoords?.lng,
            arrivedAt: formatTimeHHMM(stopStartTs),
            departedAt: formatTimeHHMM(now),
            durationMinutes,
            legDistanceKm: 0,
            isOnPlannedRoute: stopIsPlanned,
            status: stopIsPlanned
              ? 'Стоење во рута'
              : 'Стоење надвор од рута',
          });
        }
        currentStopKey = null;
        stopStartTs = 0;
        stopLogId = '';
      }

      if (!driveFirstSeenTime) {
        driveFirstSeenTime = formatTimeHHMM(now);
      }
      accumulatedDriveKm = Number((accumulatedDriveKm + movedKm).toFixed(2));
      const nearest = findNearestStore(curr);

      onRecordActivity({
        id: `move-${username}-${dateKey}`,
        dateKey,
        username,
        role,
        storeId: nearest.store?.id ? String(nearest.store.id) : undefined,
        storeCode: nearest.store?.code ? String(nearest.store.code) : undefined,
        storeName: 'Движење / возење',
        lat: curr.lat,
        lng: curr.lng,
        arrivedAt: driveFirstSeenTime,
        departedAt: formatTimeHHMM(now),
        durationMinutes: 0,
        legDistanceKm: accumulatedDriveKm,
        isOnPlannedRoute: true,
        status: 'Возење',
      });

      lastCoords = curr;
    } else {
      if (movedKm < 0.025) {
        lastCoords = curr;
      }

      const nearest = findNearestStore(curr);
      const stopKey = nearest.store
        ? `store-${nearest.store.id}`
        : `unplanned-${curr.lat.toFixed(3)}-${curr.lng.toFixed(3)}`;

      if (currentStopKey !== stopKey) {
        currentStopKey = stopKey;
        stopStartTs = now;
        stopLogId = `stop-${username}-${dateKey}-${now}`;
        stopCoords = curr;
        stopStore = nearest.store;
        stopIsPlanned = Boolean(nearest.store);
      }

      const elapsedMinutes = Math.max(
        0,
        Math.round((now - stopStartTs) / 60000)
      );

      if (elapsedMinutes >= 1 && stopLogId) {
        onRecordActivity({
          id: stopLogId,
          dateKey,
          username,
          role,
          storeId: stopStore?.id ? String(stopStore.id) : undefined,
          storeCode: stopStore?.code ? String(stopStore.code) : undefined,
          storeName: stopIsPlanned
            ? stopStore?.name || 'Дуќан од рута'
            : 'Необележано место (надвор од рута)',
          lat: stopCoords?.lat ?? curr.lat,
          lng: stopCoords?.lng ?? curr.lng,
          arrivedAt: formatTimeHHMM(stopStartTs),
          departedAt: formatTimeHHMM(now),
          durationMinutes: elapsedMinutes,
          legDistanceKm: 0,
          isOnPlannedRoute: stopIsPlanned,
          status: stopIsPlanned
            ? 'Стоење во рута'
            : 'Стоење надвор од рута',
        });
      }
    }
  };

  navigator.geolocation.getCurrentPosition(handlePosition, () => {}, {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 15000,
  });

  const watchId = navigator.geolocation.watchPosition(
    handlePosition,
    () => {},
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 15000,
    }
  );

  const intervalId = window.setInterval(() => {
    navigator.geolocation.getCurrentPosition(handlePosition, () => {}, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 15000,
    });
  }, 25000);

  return () => {
    if (typeof navigator !== 'undefined' && navigator.geolocation && watchId !== undefined) {
      navigator.geolocation.clearWatch(watchId);
    }
    window.clearInterval(intervalId);
  };
}
