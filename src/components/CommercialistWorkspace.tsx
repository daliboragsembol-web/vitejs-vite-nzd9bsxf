import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Plus,
  Trash2,
  Save,
  RefreshCw,
  LogOut,
  Phone,
  Navigation,
  MapPin,
  Map as MapIcon,
  X,
  Crosshair,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  UserPlus,
  MessageSquarePlus,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import type {
  AppUser,
  CommercialistDeliveryNote,
  DelayReasonType,
} from '../App';
import { getTodayDateKey } from '../App';

type CommScreen =
  | 'menu'
  | 'route'
  | 'create_select'
  | 'create_edit'
  | 'create_new_manual';

const ROUTE_CHUNK_SIZE = 9;
const SAVED_COMM_ROUTES_KEY = 'ag_sembol_comm_saved_routes_v1';

const WEEKDAYS = [
  'Понеделник',
  'Вторник',
  'Среда',
  'Четврток',
  'Петок',
  'Сабота',
  'Недела',
];

const DELAY_REASONS: DelayReasonType[] = [
  'Не ја сака робата',
  'Нема пари',
  'Затворен дуќан',
  'Погрешна локација',
  'Останато',
];

const QUICK_NOTE_OPTIONS = [
  'Нема нарачка',
  'Затворен дуќан',
  'Погрешна локација',
  'Нема пари',
  'Нарачка примена',
  'Да се јави утре',
];

interface SavedCommRouteTemplate {
  key: string;
  comm: string;
  day: string;
  storeIds: string[];
  updatedAt: number;
}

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
  onUpdateStore: (updated: StoreRecord) => void;
  onRefresh: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function loadSavedTemplates(): Record<string, SavedCommRouteTemplate> {
  try {
    const raw = localStorage.getItem(SAVED_COMM_ROUTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function persistSavedTemplates(
  templates: Record<string, SavedCommRouteTemplate>
) {
  try {
    localStorage.setItem(SAVED_COMM_ROUTES_KEY, JSON.stringify(templates));
  } catch {
    // Игнорирај ако локалната меморија е полна
  }
}

function makeComboKey(comm: string, day: string): string {
  return `${comm.trim().toLowerCase()}|${day.trim().toLowerCase()}`;
}

function extractCoordsOrQueryFromMapsUrl(rawUrl: string): string {
  const url = rawUrl.trim();
  if (!url) return '';

  const atMatch = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) return `${atMatch[1]},${atMatch[2]}`;

  const dMatch = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (dMatch) return `${dMatch[1]},${dMatch[2]}`;

  try {
    const parsed = new URL(url);
    const qParam =
      parsed.searchParams.get('q') ||
      parsed.searchParams.get('query') ||
      parsed.searchParams.get('destination');
    if (qParam) return qParam.trim();

    const placeMatch = parsed.pathname.match(/\/place\/([^/]+)/);
    if (placeMatch && placeMatch[1]) {
      return decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
    }
  } catch {
    // Игнорирај невалиден URL
  }

  return '';
}

function parsePairFromText(text: string): { lat: number; lng: number } | null {
  const pairMatch = text.match(
    /(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/
  );
  if (!pairMatch) return null;
  const lat = Number(pairMatch[1]);
  const lng = Number(pairMatch[2]);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0)
  ) {
    return { lat, lng };
  }
  return null;
}

function parseLatLng(st: any): { lat: number; lng: number } | null {
  const rawLat = Number(st?.lat ?? st?.latitude ?? st?.y);
  const rawLng = Number(st?.lng ?? st?.longitude ?? st?.x);
  if (
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLng) &&
    Math.abs(rawLat) <= 90 &&
    Math.abs(rawLng) <= 180 &&
    (rawLat !== 0 || rawLng !== 0)
  ) {
    return { lat: rawLat, lng: rawLng };
  }

  const candidateFields = [
    String(st?.location || '').trim(),
    String(st?.coords || '').trim(),
    String(st?.coordinates || '').trim(),
    String(st?.mapsUrl || '').trim(),
    String(st?.address || '').trim(),
  ].filter(Boolean);

  for (const field of candidateFields) {
    const extracted = field.startsWith('http')
      ? extractCoordsOrQueryFromMapsUrl(field)
      : field;
    const parsed = parsePairFromText(extracted || field);
    if (parsed) return parsed;
  }

  return null;
}

function normalizeLocationToDecimal(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const extracted = trimmed.startsWith('http')
    ? extractCoordsOrQueryFromMapsUrl(trimmed)
    : trimmed;
  const parsed = parsePairFromText(extracted || trimmed);
  if (parsed) {
    return `${parsed.lat}, ${parsed.lng}`;
  }
  return trimmed;
}

function drivingDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const latMidRad = toRad((a.lat + b.lat) / 2);
  const dx = (b.lng - a.lng) * 111.32 * Math.cos(latMidRad);
  const dy = (b.lat - a.lat) * 110.574;
  return Math.sqrt(dx * dx + dy * dy);
}

function optimizeDrivingOrder(
  points: Array<{ id: string; coords: { lat: number; lng: number } }>
): string[] {
  if (points.length <= 2) {
    return points.map((p) => p.id);
  }

  let bestTour: Array<{ id: string; coords: { lat: number; lng: number } }> | null =
    null;
  let bestTourCost = Infinity;

  const startCandidates =
    points.length > 25
      ? [0, Math.floor(points.length / 2), points.length - 1]
      : points.map((_, i) => i);

  for (const startIdx of startCandidates) {
    const remaining = [...points];
    const tour = [remaining.splice(startIdx, 1)[0]];

    while (remaining.length > 0) {
      const last = tour[tour.length - 1].coords;
      let bestIdx = 0;
      let bestDist = drivingDistanceKm(last, remaining[0].coords);
      for (let i = 1; i < remaining.length; i++) {
        const d = drivingDistanceKm(last, remaining[i].coords);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      tour.push(remaining.splice(bestIdx, 1)[0]);
    }

    let improved = true;
    let guard = 0;
    while (improved && guard < 120) {
      improved = false;
      guard += 1;
      for (let i = 0; i < tour.length - 2; i++) {
        for (let k = i + 2; k < tour.length; k++) {
          const a = tour[i].coords;
          const b = tour[i + 1].coords;
          const c = tour[k - 1].coords;
          const d = k < tour.length ? tour[k].coords : null;

          const currentEdges =
            drivingDistanceKm(a, b) + (d ? drivingDistanceKm(c, d) : 0);
          const swappedEdges =
            drivingDistanceKm(a, c) + (d ? drivingDistanceKm(b, d) : 0);

          if (swappedEdges + 0.01 < currentEdges) {
            const reversedSegment = tour.slice(i + 1, k).reverse();
            tour.splice(i + 1, k - (i + 1), ...reversedSegment);
            improved = true;
          }
        }
      }
    }

    let cost = 0;
    for (let i = 0; i < tour.length - 1; i++) {
      cost += drivingDistanceKm(tour[i].coords, tour[i + 1].coords);
    }

    if (cost < bestTourCost) {
      bestTourCost = cost;
      bestTour = tour;
    }
  }

  return (bestTour || points).map((p) => p.id);
}

function buildSuggestedOrder(
  storeIds: string[],
  storeById: Map<string, StoreRecord>
): string[] {
  const withCoords: Array<{ id: string; coords: { lat: number; lng: number } }> =
    [];
  const withoutCoords: string[] = [];

  storeIds.forEach((id) => {
    const st = storeById.get(id);
    const coords = st ? parseLatLng(st) : null;
    if (coords) {
      withCoords.push({ id, coords });
    } else {
      withoutCoords.push(id);
    }
  });

  if (withCoords.length <= 1) {
    return [...withCoords.map((x) => x.id), ...withoutCoords];
  }

  const optimizedIds = optimizeDrivingOrder(withCoords);
  return [...optimizedIds, ...withoutCoords];
}

function cleanPhoneHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '#';
}

function ensureLeafletLoaded(): Promise<any> {
  return new Promise((resolve, reject) => {
    const w = window as any;
    if (w.L && typeof w.L.map === 'function') {
      resolve(w.L);
      return;
    }

    if (!document.getElementById('leaflet-css-cdn')) {
      const link = document.createElement('link');
      link.id = 'leaflet-css-cdn';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }

    const existingScript = document.getElementById(
      'leaflet-js-cdn'
    ) as HTMLScriptElement | null;
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve((window as any).L));
      existingScript.addEventListener('error', () =>
        reject(new Error('Leaflet failed to load'))
      );
      return;
    }

    const script = document.createElement('script');
    script.id = 'leaflet-js-cdn';
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => resolve((window as any).L);
    script.onerror = () => reject(new Error('Leaflet failed to load'));
    document.head.appendChild(script);
  });
}

export default function CommercialistWorkspace({
  user,
  stores,
  commNotes,
  isSyncing,
  onSaveCommNote,
  onUpdateStore,
  onRefresh,
  onLogout,
  onNotify,
}: CommercialistWorkspaceProps) {
  const commKey = String(user?.username || user?.name || 'commercialist').trim();
  const todayKey = getTodayDateKey();
  const safeStores = Array.isArray(stores) ? stores.filter(Boolean) : [];
  const safeNotes = Array.isArray(commNotes) ? commNotes.filter(Boolean) : [];

  const [screen, setScreen] = useState<CommScreen>('menu');
  const [savedTemplates, setSavedTemplates] = useState<
    Record<string, SavedCommRouteTemplate>
  >(loadSavedTemplates);

  const [extraCreatedStores, setExtraCreatedStores] = useState<StoreRecord[]>(
    []
  );

  const [routeComm, setRouteComm] = useState<string>('');
  const [routeDay, setRouteDay] = useState<string>('');
  const [activeStoreIds, setActiveStoreIds] = useState<string[]>([]);
  const [activePosDrafts, setActivePosDrafts] = useState<
    Record<number, string>
  >({});

  const [visitStatusMap, setVisitStatusMap] = useState<
    Record<
      string,
      {
        status: 'pending' | 'completed' | 'delayed';
        reason?: DelayReasonType;
        note?: string;
      }
    >
  >({});

  const [editingPhoneStoreId, setEditingPhoneStoreId] = useState<string | null>(
    null
  );
  const [phoneInputDraft, setPhoneInputDraft] = useState<string>('');

  const [editingCodeStoreId, setEditingCodeStoreId] = useState<string | null>(
    null
  );
  const [codeInputDraft, setCodeInputDraft] = useState<string>('');

  const [gpsLoadingStoreId, setGpsLoadingStoreId] = useState<string | null>(
    null
  );

  // Прозор за забелешка + избор на текст + копче за моментална GPS локација
  const [noteModalStoreId, setNoteModalStoreId] = useState<string | null>(null);
  const [noteModalText, setNoteModalText] = useState<string>('');
  const [noteModalShowLocEditor, setNoteModalShowLocEditor] =
    useState<boolean>(false);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  const [navBatchIndex, setNavBatchIndex] = useState<number>(0);
  const [navStarted, setNavStarted] = useState<boolean>(false);

  const [createComm, setCreateComm] = useState<string>('');
  const [createDay, setCreateDay] = useState<string>('');
  const [createPoolIds, setCreatePoolIds] = useState<string[]>([]);
  const [createSelectedIds, setCreateSelectedIds] = useState<string[]>([]);
  const [createPosDrafts, setCreatePosDrafts] = useState<
    Record<number, string>
  >({});
  const [createSearchInput, setCreateSearchInput] = useState<string>('');

  const [manualComm, setManualComm] = useState<string>('');
  const [manualDay, setManualDay] = useState<string>('');
  const [manualName, setManualName] = useState<string>('');
  const [manualCode, setManualCode] = useState<string>('');
  const [manualPhone, setManualPhone] = useState<string>('');
  const [manualLocation, setManualLocation] = useState<string>('');
  const [manualOrderPos, setManualOrderPos] = useState<string>('');
  const [manualGpsLoading, setManualGpsLoading] = useState<boolean>(false);
  const [manualDraftStoreIds, setManualDraftStoreIds] = useState<string[]>([]);

  const [fullRouteMapIds, setFullRouteMapIds] = useState<string[] | null>(
    null
  );
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);

  const allCombinedStores = useMemo(() => {
    const byId = new Map<string, StoreRecord>();
    safeStores.forEach((s) => {
      if (s?.id) byId.set(String(s.id), s);
    });
    extraCreatedStores.forEach((s) => {
      if (s?.id && !byId.has(String(s.id))) {
        byId.set(String(s.id), s);
      }
    });
    return Array.from(byId.values());
  }, [safeStores, extraCreatedStores]);

  const storeById = useMemo(() => {
    const map = new Map<string, StoreRecord>();
    allCombinedStores.forEach((s) => {
      if (s.id) map.set(String(s.id), s);
    });
    return map;
  }, [allCombinedStores]);

  const todayNotesMap = useMemo(() => {
    const map = new Map<string, string>();
    safeNotes.forEach((n) => {
      if (n.dateKey === todayKey && String(n.noteText || '').trim()) {
        map.set(String(n.storeId), String(n.noteText).trim());
      }
    });
    return map;
  }, [safeNotes, todayKey]);

  const commercialistsList = useMemo(() => {
    const set = new Set<string>();
    if (commKey) set.add(commKey);
    allCombinedStores.forEach((s: any) => {
      const c = String(
        s.commercialist || s.commName || s.salesRep || s.agent || ''
      ).trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allCombinedStores, commKey]);

  const daysList = useMemo(() => {
    const set = new Set<string>(WEEKDAYS);
    allCombinedStores.forEach((s: any) => {
      const d = String(s.day || s.visitDay || s.routeDay || '').trim();
      if (d) set.add(d);
    });
    return Array.from(set);
  }, [allCombinedStores]);

  useEffect(() => {
    if (!routeComm && commercialistsList.length > 0) {
      const matched = commercialistsList.find(
        (c) => c.toLowerCase() === commKey.toLowerCase()
      );
      if (matched) setRouteComm(matched);
    }
    if (!createComm && commercialistsList.length > 0) {
      const matched = commercialistsList.find(
        (c) => c.toLowerCase() === commKey.toLowerCase()
      );
      if (matched) setCreateComm(matched);
    }
    if (!manualComm && commercialistsList.length > 0) {
      const matched = commercialistsList.find(
        (c) => c.toLowerCase() === commKey.toLowerCase()
      );
      setManualComm(matched || commKey);
    }
  }, [commercialistsList, commKey, routeComm, createComm, manualComm]);

  const filterStoresByCriteria = (comm: string, day: string): StoreRecord[] => {
    if (!comm && !day) return [];
    return allCombinedStores.filter((s: any) => {
      const sComm = String(
        s.commercialist || s.commName || s.salesRep || s.agent || ''
      )
        .trim()
        .toLowerCase();
      const sDay = String(s.day || s.visitDay || s.routeDay || '')
        .trim()
        .toLowerCase();

      if (comm && sComm && sComm !== comm.trim().toLowerCase()) return false;
      if (day && sDay && sDay !== day.trim().toLowerCase()) return false;
      return true;
    });
  };

  useEffect(() => {
    if (!routeComm && !routeDay) {
      setActiveStoreIds([]);
      return;
    }

    const comboKey = makeComboKey(routeComm, routeDay);
    const saved = savedTemplates[comboKey];
    if (saved && saved.storeIds.length > 0) {
      const validSaved = saved.storeIds.filter((id) => storeById.has(id));
      setActiveStoreIds(validSaved);
    } else {
      const matched = filterStoresByCriteria(routeComm, routeDay);
      setActiveStoreIds(matched.map((s) => String(s.id)));
    }
    setActivePosDrafts({});
    setNavBatchIndex(0);
    setNavStarted(false);
  }, [routeComm, routeDay, savedTemplates, storeById]);

  const launchExternalUrl = (url: string) => {
    if (!url) return;
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      window.location.href = url;
    }
  };

  const getStoreWaypointString = (storeId: string): string => {
    const st: any = storeById.get(String(storeId));
    if (!st) return '';

    const coords = parseLatLng(st);
    if (coords) {
      return `${coords.lat},${coords.lng}`;
    }

    const loc = String(st.location || '').trim();
    if (loc) {
      if (loc.startsWith('http://') || loc.startsWith('https://')) {
        const extracted = extractCoordsOrQueryFromMapsUrl(loc);
        if (extracted) return extracted;
      } else {
        return loc;
      }
    }

    return [st.address, st.name, st.city || st.route, 'North Macedonia']
      .map((x) => String(x || '').trim())
      .filter(Boolean)
      .join(', ');
  };

  const buildSingleStopMapsUrl = (storeId: string): string => {
    const st: any = storeById.get(String(storeId));
    const loc = String(st?.location || '').trim();
    if (loc.startsWith('http://') || loc.startsWith('https://')) {
      return loc;
    }
    const target = getStoreWaypointString(storeId);
    if (!target) return '';
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      target
    )}&travelmode=driving`;
  };

  const buildBatchMapsUrl = (storeIds: string[]): string => {
    const targets = storeIds
      .map((id) => getStoreWaypointString(id))
      .filter(Boolean);

    if (!targets.length) return '';
    if (targets.length === 1) {
      return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
        targets[0]
      )}&travelmode=driving`;
    }

    const limited = targets.slice(0, ROUTE_CHUNK_SIZE);
    const destination = limited[limited.length - 1];
    const waypoints = limited.slice(0, -1).join('|');
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      destination
    )}&waypoints=${encodeURIComponent(waypoints)}&travelmode=driving`;
  };

  const getBatches = (storeIds: string[]): string[][] => {
    const chunks: string[][] = [];
    for (let i = 0; i < storeIds.length; i += ROUTE_CHUNK_SIZE) {
      chunks.push(storeIds.slice(i, i + ROUTE_CHUNK_SIZE));
    }
    return chunks;
  };

  const handleStartOrContinueNavigation = (storeIds: string[]) => {
    if (!storeIds.length) {
      onNotify('error', 'Нема дуќани во избраната рута.');
      return;
    }
    const batches = getBatches(storeIds);
    const safeIdx = Math.min(navBatchIndex, batches.length - 1);
    const batchIds = batches[safeIdx] || [];
    const url = buildBatchMapsUrl(batchIds);
    if (!url) {
      onNotify('error', 'Нема доволно податоци за локација.');
      return;
    }

    launchExternalUrl(url);
    setNavStarted(true);

    if (batches.length > 1) {
      const nextIdx = (safeIdx + 1) % batches.length;
      setNavBatchIndex(nextIdx);
      onNotify(
        'success',
        `Отворена навигација за следните ${batchIds.length} точки. По завршување стисни „Продолжи со рутата“.`
      );
    }
  };

  const handleApplySuggestedOrderToActive = () => {
    if (activeStoreIds.length <= 1) return;
    const suggested = buildSuggestedOrder(activeStoreIds, storeById);
    setActiveStoreIds(suggested);
    setActivePosDrafts({});
    setNavBatchIndex(0);
    setNavStarted(false);
    onNotify(
      'success',
      'Оптимизиран е редоследот за возење без непотребно враќање назад.'
    );
  };

  const applyActivePositionChange = (fromIdx: number, rawValue: string) => {
    const clean = rawValue.replace(/[^\d]/g, '');
    setActivePosDrafts((prev) => ({ ...prev, [fromIdx]: clean }));

    if (!clean) return;
    const parsed = Number.parseInt(clean, 10);
    if (Number.isNaN(parsed)) return;

    const total = activeStoreIds.length;
    if (total <= 1) return;

    const clampedTargetIdx = Math.max(0, Math.min(total - 1, parsed - 1));
    if (clampedTargetIdx === fromIdx) {
      setActivePosDrafts({});
      return;
    }

    const copy = [...activeStoreIds];
    const [movedItem] = copy.splice(fromIdx, 1);
    copy.splice(clampedTargetIdx, 0, movedItem);

    setActiveStoreIds(copy);
    setActivePosDrafts({});
    onNotify(
      'success',
      `Привремено поместено на позиција #${clampedTargetIdx + 1}.`
    );
  };

  const handleCaptureCurrentGps = (st: StoreRecord) => {
    if (!navigator.geolocation) {
      onNotify('error', 'Уредот не поддржува GPS локација.');
      return;
    }

    setGpsLoadingStoreId(st.id);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const decimalLoc = `${pos.coords.latitude}, ${pos.coords.longitude}`;
        const updatedStore: StoreRecord = {
          ...st,
          location: decimalLoc,
        };
        onUpdateStore(updatedStore);
        setExtraCreatedStores((prev) =>
          prev.map((item) => (item.id === st.id ? updatedStore : item))
        );
        setGpsLoadingStoreId(null);
        setNoteModalShowLocEditor(false);
        onNotify(
          'success',
          `Зачувана моментална GPS локација (${decimalLoc}) во главната база.`
        );
      },
      () => {
        setGpsLoadingStoreId(null);
        onNotify(
          'error',
          'Не може да се преземе GPS локација. Провери дозвола за локација.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleSavePhone = (st: StoreRecord) => {
    const clean = phoneInputDraft.trim();
    if (!clean) {
      onNotify('error', 'Внеси телефонски број.');
      return;
    }
    const updatedStore: StoreRecord = {
      ...st,
      phone: clean,
    };
    onUpdateStore(updatedStore);
    setExtraCreatedStores((prev) =>
      prev.map((item) => (item.id === st.id ? updatedStore : item))
    );
    setEditingPhoneStoreId(null);
    setPhoneInputDraft('');
    onNotify('success', `Телефонот (${clean}) е зачуван во главната база.`);
  };

  const handleSaveCode = (st: StoreRecord) => {
    const clean = codeInputDraft.trim();
    if (!clean) {
      onNotify('error', 'Внеси шифра на дуќанот.');
      return;
    }
    const updatedStore: StoreRecord = {
      ...st,
      code: clean,
    };
    onUpdateStore(updatedStore);
    setExtraCreatedStores((prev) =>
      prev.map((item) => (item.id === st.id ? updatedStore : item))
    );
    setEditingCodeStoreId(null);
    setCodeInputDraft('');
    onNotify('success', `Шифрата (${clean}) е зачувана во главната база.`);
  };

  const getNoteValue = (storeId: string): string => {
    if (Object.prototype.hasOwnProperty.call(draftNotes, storeId)) {
      return draftNotes[storeId];
    }
    return todayNotesMap.get(storeId) || '';
  };

  const openNoteModalForStore = (storeId: string) => {
    setNoteModalStoreId(storeId);
    setNoteModalText(getNoteValue(storeId));
    setNoteModalShowLocEditor(false);
  };

  const handleSelectQuickNoteOption = (optionText: string) => {
    setNoteModalText((prev) => {
      const current = prev.trim();
      if (!current) return optionText;
      if (current.includes(optionText)) return prev;
      return `${current}, ${optionText}`;
    });
  };

  const handleSaveNoteFromModal = () => {
    if (!noteModalStoreId) return;
    const trimmed = noteModalText;
    setDraftNotes((prev) => ({ ...prev, [noteModalStoreId]: trimmed }));
    onSaveCommNote(noteModalStoreId, commKey, trimmed);
    setNoteModalStoreId(null);
    setNoteModalText('');
    setNoteModalShowLocEditor(false);
    onNotify(
      'success',
      trimmed.trim() ? 'Забелешката е зачувана.' : 'Забелешката е избришана.'
    );
  };

  const handleCaptureManualGps = () => {
    if (!navigator.geolocation) {
      onNotify('error', 'Уредот не поддржува GPS локација.');
      return;
    }
    setManualGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const decimalLoc = `${pos.coords.latitude}, ${pos.coords.longitude}`;
        setManualLocation(decimalLoc);
        setManualGpsLoading(false);
        onNotify('success', `Преземена GPS локација: ${decimalLoc}`);
      },
      () => {
        setManualGpsLoading(false);
        onNotify(
          'error',
          'Не може да се преземе GPS локација. Може да оставиш празно или да внесеш рачно.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleAddManualStoreToNewRoute = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = manualName.trim();
    if (!cleanName) {
      onNotify('error', 'Внеси име на дуќан.');
      return;
    }

    const chosenComm = (manualComm || commKey).trim();
    const chosenDay = manualDay.trim();
    const cleanCode = manualCode.trim();
    const cleanPhone = manualPhone.trim();
    const cleanLoc = normalizeLocationToDecimal(manualLocation);

    const newRecord: StoreRecord = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      code: cleanCode,
      phone: cleanPhone,
      location: cleanLoc,
      day: chosenDay,
      commercialist: chosenComm,
    } as StoreRecord;

    setExtraCreatedStores((prev) => [newRecord, ...prev]);
    onUpdateStore(newRecord);

    const parsedPos = Number.parseInt(manualOrderPos.replace(/[^\d]/g, ''), 10);
    setManualDraftStoreIds((prev) => {
      const next = [...prev];
      if (!Number.isNaN(parsedPos) && parsedPos >= 1) {
        const insertIdx = Math.max(0, Math.min(next.length, parsedPos - 1));
        next.splice(insertIdx, 0, newRecord.id);
      } else {
        next.push(newRecord.id);
      }
      return next;
    });

    setManualName('');
    setManualCode('');
    setManualPhone('');
    setManualLocation('');
    setManualOrderPos('');

    onNotify(
      'success',
      `Додаден дуќан „${cleanName}“. Непополнетите полиња автоматски ќе се пријават при наредно користење.`
    );
  };

  const handleSaveAndActivateManualRoute = () => {
    if (manualDraftStoreIds.length === 0) {
      onNotify('error', 'Додади барем еден дуќан во новата рута.');
      return;
    }
    const chosenComm = (manualComm || commKey).trim();
    const chosenDay = manualDay.trim();

    const comboKey = makeComboKey(chosenComm, chosenDay);
    const nextTemplates = {
      ...savedTemplates,
      [comboKey]: {
        key: comboKey,
        comm: chosenComm,
        day: chosenDay,
        storeIds: manualDraftStoreIds,
        updatedAt: Date.now(),
      },
    };
    setSavedTemplates(nextTemplates);
    persistSavedTemplates(nextTemplates);

    setRouteComm(chosenComm);
    setRouteDay(chosenDay);
    setActiveStoreIds([...manualDraftStoreIds]);
    setNavBatchIndex(0);
    setNavStarted(false);
    setScreen('route');
    onNotify(
      'success',
      `Новата рута (${manualDraftStoreIds.length} дуќани) е зачувана и активирана.`
    );
  };

  const handleEnterCreateEditor = () => {
    if (!createComm && !createDay) {
      onNotify('error', 'Избери барем еден филтер (комерцијалист или ден).');
      return;
    }
    const matched = filterStoresByCriteria(createComm, createDay);
    const comboKey = makeComboKey(createComm, createDay);
    const existingSaved = savedTemplates[comboKey];

    const poolIds = matched.map((s) => String(s.id));
    if (existingSaved && existingSaved.storeIds.length > 0) {
      const validSaved = existingSaved.storeIds.filter((id) =>
        storeById.has(id)
      );
      const mergedPool = Array.from(new Set([...validSaved, ...poolIds]));
      setCreatePoolIds(mergedPool);
      setCreateSelectedIds(validSaved);
    } else {
      setCreatePoolIds(poolIds);
      setCreateSelectedIds(poolIds);
    }

    setCreatePosDrafts({});
    setCreateSearchInput('');
    setScreen('create_edit');
  };

  const toggleCreateStore = (id: string) => {
    setCreateSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setCreatePosDrafts({});
  };

  const handleCreateSelectAll = () => {
    setCreateSelectedIds([...createPoolIds]);
    setCreatePosDrafts({});
  };

  const handleCreateDeselectAll = () => {
    setCreateSelectedIds([]);
    setCreatePosDrafts({});
  };

  const handleApplySuggestedOrderToCreate = () => {
    if (createSelectedIds.length <= 1) return;
    const suggested = buildSuggestedOrder(createSelectedIds, storeById);
    setCreateSelectedIds(suggested);
    setCreatePosDrafts({});
    onNotify(
      'success',
      'Оптимизиран е редоследот за возење без непотребно враќање назад.'
    );
  };

  const createSearchMatches = useMemo(() => {
    const q = createSearchInput.trim().toLowerCase();
    if (!q) return [];
    return allCombinedStores
      .filter(
        (s) =>
          String(s.code || '')
            .trim()
            .toLowerCase()
            .includes(q) ||
          String(s.name || '')
            .toLowerCase()
            .includes(q)
      )
      .slice(0, 8);
  }, [allCombinedStores, createSearchInput]);

  const handleAddStoreToCreate = (st: StoreRecord) => {
    const id = String(st.id);
    setCreatePoolIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setCreateSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setCreateSearchInput('');
    onNotify('success', `Додаден: ${st.name || st.code}`);
  };

  const applyCreatePositionChange = (fromIdx: number, rawValue: string) => {
    const clean = rawValue.replace(/[^\d]/g, '');
    setCreatePosDrafts((prev) => ({ ...prev, [fromIdx]: clean }));

    if (!clean) return;
    const parsed = Number.parseInt(clean, 10);
    if (Number.isNaN(parsed)) return;

    const total = createSelectedIds.length;
    if (total <= 1) return;

    const clampedTargetIdx = Math.max(0, Math.min(total - 1, parsed - 1));
    if (clampedTargetIdx === fromIdx) {
      setCreatePosDrafts({});
      return;
    }

    const copy = [...createSelectedIds];
    const [movedItem] = copy.splice(fromIdx, 1);
    copy.splice(clampedTargetIdx, 0, movedItem);

    setCreateSelectedIds(copy);
    setCreatePosDrafts({});
    onNotify('success', `Поместено на позиција #${clampedTargetIdx + 1}.`);
  };

  const savePermanentTemplate = (): boolean => {
    if (createSelectedIds.length === 0) {
      onNotify('error', 'Селектирај барем еден дуќан.');
      return false;
    }
    const comboKey = makeComboKey(createComm, createDay);
    const nextTemplates = {
      ...savedTemplates,
      [comboKey]: {
        key: comboKey,
        comm: createComm,
        day: createDay,
        storeIds: createSelectedIds,
        updatedAt: Date.now(),
      },
    };
    setSavedTemplates(nextTemplates);
    persistSavedTemplates(nextTemplates);
    return true;
  };

  const handleSavePermanentOnly = () => {
    if (!savePermanentTemplate()) return;
    onNotify(
      'success',
      `Постојаната рута (${createSelectedIds.length} дуќани) е зачувана за следните недели.`
    );
  };

  const handleActivateCreatedRoute = () => {
    if (!savePermanentTemplate()) return;
    setRouteComm(createComm);
    setRouteDay(createDay);
    setActiveStoreIds([...createSelectedIds]);
    setNavBatchIndex(0);
    setNavStarted(false);
    onNotify(
      'success',
      `Рутата е зачувана и активирана (${createSelectedIds.length} дуќани).`
    );
    setScreen('route');
  };

  const mapPoints = useMemo(() => {
    if (!fullRouteMapIds) return [];
    return fullRouteMapIds.map((id, index) => {
      const st: any = storeById.get(String(id));
      const coords = parseLatLng(st);
      return {
        index: index + 1,
        id: String(id),
        code: st?.code || '—',
        name: st?.name || 'Дуќан',
        city: st?.city || st?.route || '',
        coords,
      };
    });
  }, [fullRouteMapIds, storeById]);

  useEffect(() => {
    if (!fullRouteMapIds) return;

    const validCoords = mapPoints
      .filter((p) => p.coords)
      .map((p) => [p.coords!.lat, p.coords!.lng] as [number, number]);

    if (validCoords.length === 0) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    const timers: number[] = [];

    const mountMap = (L: any) => {
      if (cancelled || !L) return;
      const container = mapContainerRef.current;
      if (!container) {
        timers.push(window.setTimeout(() => mountMap(L), 60));
        return;
      }

      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }

      const map = L.map(container, {
        zoomControl: true,
        preferCanvas: true,
      });
      mapInstanceRef.current = map;

      const osmLayer = L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          attribution: '&copy; OpenStreetMap',
          maxZoom: 19,
        }
      );

      const cartoLayer = L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
        {
          attribution: '&copy; OpenStreetMap &copy; CARTO',
          maxZoom: 19,
        }
      );

      let tileErrors = 0;
      osmLayer.on('tileerror', () => {
        tileErrors += 1;
        if (tileErrors >= 2 && !map.hasLayer(cartoLayer)) {
          map.removeLayer(osmLayer);
          cartoLayer.addTo(map);
        }
      });

      osmLayer.addTo(map);

      mapPoints.forEach((pt) => {
        if (!pt.coords) return;
        const badge = L.divIcon({
          className: 'custom-route-pin',
          html: `<div style="background:#1d4ed8;color:#fff;font-weight:800;font-size:13px;width:30px;height:30px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${pt.index}</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });

        L.marker([pt.coords.lat, pt.coords.lng], { icon: badge })
          .addTo(map)
          .bindPopup(
            `<strong>#${pt.index} [${pt.code}] ${pt.name}</strong><br/>${pt.city}`
          );
      });

      if (validCoords.length > 1) {
        const polyline = L.polyline(validCoords, {
          color: '#2563eb',
          weight: 4,
          opacity: 0.9,
        }).addTo(map);
        map.fitBounds(polyline.getBounds(), { padding: [32, 32] });
      } else {
        map.setView(validCoords[0], 15);
      }

      const refreshLayout = () => {
        if (!cancelled && mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize({ pan: false });
        }
      };

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => refreshLayout());
        resizeObserver.observe(container);
      }

      [50, 180, 450, 900, 1500].forEach((delay) => {
        timers.push(window.setTimeout(refreshLayout, delay));
      });
    };

    ensureLeafletLoaded()
      .then((L) => mountMap(L))
      .catch(() => {
        // Игнорирај ако нема пристап до Leaflet
      });

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [fullRouteMapIds, mapPoints]);

  const noteModalStore: any = noteModalStoreId
    ? storeById.get(noteModalStoreId)
    : null;

  const noteModal = noteModalStore ? (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={() => setNoteModalStoreId(null)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-4 space-y-3 shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-base font-extrabold text-slate-900 truncate">
            [{noteModalStore.code || 'Без шифра'}]{' '}
            {noteModalStore.name || 'Дуќан'}
          </div>
          <button
            type="button"
            onClick={() => setNoteModalStoreId(null)}
            className="p-1.5 rounded-lg bg-slate-100 text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold text-slate-600">
            Избор на готов текст:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_NOTE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => handleSelectQuickNoteOption(opt)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-800 border border-slate-200 text-xs font-semibold"
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <textarea
          rows={3}
          autoFocus
          value={noteModalText}
          onChange={(e) => setNoteModalText(e.target.value)}
          placeholder="Внеси или дополни забелешка..."
          className="w-full rounded-xl border border-slate-300 p-3 text-sm bg-white focus:outline-none focus:border-blue-500"
        />

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 truncate">
              Локација: {noteModalStore.location || 'Нема'}
            </span>
            <button
              type="button"
              onClick={() => setNoteModalShowLocEditor((prev) => !prev)}
              className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold inline-flex items-center gap-1 shrink-0"
            >
              <MapPin className="w-3.5 h-3.5" />
              Смени локација
            </button>
          </div>

          {noteModalShowLocEditor && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs">
              <button
                type="button"
                disabled={gpsLoadingStoreId === noteModalStore.id}
                onClick={() => handleCaptureCurrentGps(noteModalStore)}
                className="w-full px-3 py-2.5 rounded-xl bg-emerald-600 text-white font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Crosshair className="w-4 h-4" />
                {gpsLoadingStoreId === noteModalStore.id
                  ? 'Се презема моментална локација...'
                  : 'Земи моментална локација'}
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setNoteModalStoreId(null)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
          >
            Затвори
          </button>
          <button
            type="button"
            onClick={handleSaveNoteFromModal}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            Зачувај забелешка
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const fullRouteModal = fullRouteMapIds ? (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5"
      onClick={() => setFullRouteMapIds(null)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <div className="text-lg font-extrabold text-slate-900">
              Цела рута на мапа ({fullRouteMapIds.length} точки)
            </div>
            <div className="text-sm text-slate-500">
              Преглед на сите точки и редоследот на движење
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFullRouteMapIds(null)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold inline-flex items-center gap-1.5"
          >
            <X className="w-4 h-4" />
            Затвори
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {mapPoints.some((p) => p.coords) ? (
            <div
              ref={mapContainerRef}
              style={{ minHeight: '320px' }}
              className="w-full h-80 sm:h-96 rounded-xl border border-slate-200 bg-slate-100 z-0"
            />
          ) : (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-sm text-amber-950 font-medium">
              Нема внесени GPS координати за точките — подолу е прикажан
              целосниот редослед на дуќаните.
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-base font-bold text-slate-900">
              Редослед на движење ({mapPoints.length} дуќани)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {mapPoints.map((pt) => (
                <div
                  key={`${pt.id}-${pt.index}`}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm flex items-center gap-2.5"
                >
                  <span className="w-7 h-7 rounded-full bg-blue-600 text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                    {pt.index}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-900 truncate">
                      [{pt.code}] {pt.name}
                    </div>
                    {pt.city && (
                      <div className="text-xs text-slate-500 truncate">
                        {pt.city}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  const renderHeader = (title: string, backTarget: CommScreen | null) => (
    <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 className="text-lg font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500">Комерцијалист: {commKey}</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isSyncing}
          className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw
            className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
          />
          Освежи
        </button>
        {backTarget && (
          <button
            type="button"
            onClick={() => setScreen(backTarget)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold"
          >
            Назад
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-sm font-bold inline-flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          Одлогирај се
        </button>
      </div>
    </header>
  );

  if (screen === 'menu') {
    return (
      <div className="space-y-4">
        {renderHeader('Аг Сембол — Комерцијалист', null)}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setScreen('route')}
            className="text-left p-6 rounded-2xl bg-white border border-slate-200 hover:border-blue-400 transition space-y-1.5"
          >
            <div className="text-lg font-bold text-blue-700">1. Рута</div>
            <div className="text-sm text-slate-500">
              Избор на рута, навигација, предлог рута, GPS локации, телефони и
              забелешки
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('create_select')}
            className="text-left p-6 rounded-2xl bg-white border border-slate-200 hover:border-emerald-400 transition space-y-1.5"
          >
            <div className="text-lg font-bold text-emerald-700">
              2. Креирај рута
            </div>
            <div className="text-sm text-slate-500">
              Постојана поставеност по база или креирање нова рута за нов реон
            </div>
          </button>
        </div>
      </div>
    );
  }

  if (screen === 'route') {
    const batches = getBatches(activeStoreIds);
    const hasMoreBatches = batches.length > 1 && navStarted;

    return (
      <div className="space-y-3 text-base">
        {renderHeader('1. Рута', 'menu')}
        {fullRouteModal}
        {noteModal}

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              value={routeComm}
              onChange={(e) => setRouteComm(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-medium"
            >
              <option value="">1. Комерцијалист</option>
              {commercialistsList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={routeDay}
              onChange={(e) => setRouteDay(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-medium"
            >
              <option value="">2. Ден</option>
              {daysList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {activeStoreIds.length > 0 && (
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-700">
                Активна рута: {activeStoreIds.length} дуќани
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleStartOrContinueNavigation(activeStoreIds)
                  }
                  className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Navigation className="w-4 h-4" />
                  {hasMoreBatches
                    ? 'Продолжи со рутата'
                    : 'Пушти навигација'}
                </button>

                <button
                  type="button"
                  onClick={() => setFullRouteMapIds(activeStoreIds)}
                  className="px-3 py-2 rounded-xl bg-sky-50 text-sky-800 border border-sky-200 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <MapIcon className="w-4 h-4" />
                  Види ја целата рута
                </button>

                <button
                  type="button"
                  onClick={handleApplySuggestedOrderToActive}
                  className="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  Предлог рута
                </button>
              </div>
            </div>
          )}
        </div>

        {activeStoreIds.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-base text-slate-500">
            Избери Комерцијалист и Ден за да се вчита активната рута.
          </div>
        ) : (
          <div className="space-y-2">
            {activeStoreIds.map((storeId, idx) => {
              const st: any = storeById.get(storeId);
              if (!st) return null;

              const hasCoords = Boolean(parseLatLng(st) || st.location?.trim());
              const hasPhone = Boolean(st.phone && String(st.phone).trim());
              const hasCode = Boolean(st.code && String(st.code).trim());
              const posVal =
                idx in activePosDrafts
                  ? activePosDrafts[idx]
                  : String(idx + 1);
              const existingNote = getNoteValue(st.id).trim();
              const visit = visitStatusMap[st.id] || { status: 'pending' };

              return (
                <div
                  key={`${st.id}-${idx}`}
                  className="bg-white rounded-xl border border-slate-200 px-3 py-2.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 flex items-start gap-2">
                      <input
                        type="number"
                        min={1}
                        max={activeStoreIds.length}
                        value={posVal}
                        onChange={(e) =>
                          applyActivePositionChange(idx, e.target.value)
                        }
                        onBlur={() =>
                          setActivePosDrafts((prev) => {
                            const next = { ...prev };
                            delete next[idx];
                            return next;
                          })
                        }
                        className="w-12 rounded-lg border border-blue-300 bg-blue-50/50 px-1 py-1 text-center text-sm font-extrabold text-blue-800 shrink-0 mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-extrabold text-slate-900 leading-snug break-words">
                          <span className="text-blue-700 mr-1.5">
                            [{st.code || 'Без шифра'}]
                          </span>
                          <span>{st.name || 'Дуќан'}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5 text-xs">
                          {hasPhone ? (
                            <a
                              href={cleanPhoneHref(st.phone!)}
                              className="inline-flex items-center gap-1 text-emerald-700 font-bold hover:underline"
                            >
                              <Phone className="w-3.5 h-3.5" />
                              {st.phone}
                            </a>
                          ) : (
                            <span className="text-slate-400 font-medium">
                              Нема телефон
                            </span>
                          )}
                          {existingNote && (
                            <span className="text-blue-700 font-semibold truncate max-w-[220px]">
                              • Забелешка: {existingNote}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openNoteModalForStore(st.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 border ${
                          existingNote
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 text-slate-800 border-slate-200'
                        }`}
                      >
                        <MessageSquarePlus className="w-3.5 h-3.5" />
                        Забелешка
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const url = buildSingleStopMapsUrl(st.id);
                          if (!url) {
                            onNotify('error', 'Нема локација за дуќанот.');
                            return;
                          }
                          launchExternalUrl(url);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Навигација
                      </button>
                    </div>
                  </div>

                  {!hasCoords && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 font-semibold">
                      <span>Нема GPS локација</span>
                      <button
                        type="button"
                        disabled={gpsLoadingStoreId === st.id}
                        onClick={() => handleCaptureCurrentGps(st)}
                        className="px-2.5 py-1 rounded-md bg-amber-600 text-white font-bold inline-flex items-center gap-1"
                      >
                        <Crosshair className="w-3 h-3" />
                        {gpsLoadingStoreId === st.id
                          ? 'GPS...'
                          : 'Зачувај GPS'}
                      </button>
                    </div>
                  )}

                  {!hasPhone && (
                    <div className="rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-950 font-semibold">
                      <span>Нема телефон</span>
                      {editingPhoneStoreId === st.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="tel"
                            value={phoneInputDraft}
                            onChange={(e) => setPhoneInputDraft(e.target.value)}
                            placeholder="07X XXX XXX"
                            className="rounded-md border border-sky-300 px-2 py-0.5 bg-white text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => handleSavePhone(st)}
                            className="px-2.5 py-0.5 rounded-md bg-sky-600 text-white font-bold"
                          >
                            Зачувај
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPhoneStoreId(st.id);
                            setPhoneInputDraft('');
                          }}
                          className="px-2.5 py-0.5 rounded-md bg-sky-600 text-white font-bold"
                        >
                          Додади телефон
                        </button>
                      )}
                    </div>
                  )}

                  {!hasCode && (
                    <div className="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-950 font-semibold">
                      <span>Нема шифра</span>
                      {editingCodeStoreId === st.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={codeInputDraft}
                            onChange={(e) => setCodeInputDraft(e.target.value)}
                            placeholder="Шифра..."
                            className="rounded-md border border-indigo-300 px-2 py-0.5 bg-white text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveCode(st)}
                            className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white font-bold"
                          >
                            Зачувај
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCodeStoreId(st.id);
                            setCodeInputDraft('');
                          }}
                          className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white font-bold"
                        >
                          Додади шифра
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex gap-2 text-xs pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setVisitStatusMap((prev) => ({
                          ...prev,
                          [st.id]: { status: 'completed' },
                        }))
                      }
                      className={`flex-1 py-1.5 rounded-lg font-bold ${
                        visit.status === 'completed'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      Завршено
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setVisitStatusMap((prev) => ({
                          ...prev,
                          [st.id]: {
                            status: 'delayed',
                            reason: visit.reason || 'Затворен дуќан',
                          },
                        }))
                      }
                      className={`flex-1 py-1.5 rounded-lg font-bold ${
                        visit.status === 'delayed'
                          ? 'bg-amber-600 text-white'
                          : 'bg-amber-50 text-amber-900 border border-amber-200'
                      }`}
                    >
                      Одложено
                    </button>
                  </div>

                  {visit.status === 'delayed' && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 p-2 text-xs">
                      <select
                        value={visit.reason || 'Затворен дуќан'}
                        onChange={(e) =>
                          setVisitStatusMap((prev) => ({
                            ...prev,
                            [st.id]: {
                              ...visit,
                              status: 'delayed',
                              reason: e.target.value as DelayReasonType,
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-rose-300 px-2.5 py-1.5 bg-white"
                      >
                        {DELAY_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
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

  if (screen === 'create_select') {
    const previewMatched = filterStoresByCriteria(createComm, createDay);

    return (
      <div className="space-y-4 text-base">
        {renderHeader('2. Креирај рута — Избор од база', 'menu')}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-base font-bold text-slate-900">
              Избери постоечка рута од база
            </div>
            <button
              type="button"
              onClick={() => {
                setManualComm(createComm || routeComm || commKey);
                setManualDay(createDay || routeDay || '');
                setManualDraftStoreIds([]);
                setScreen('create_new_manual');
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-extrabold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              Креирај нова рута
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={createComm}
              onChange={(e) => setCreateComm(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white font-medium"
            >
              <option value="">1. Комерцијалист</option>
              {commercialistsList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={createDay}
              onChange={(e) => setCreateDay(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white font-medium"
            >
              <option value="">2. Ден</option>
              {daysList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="text-sm font-semibold text-slate-600">
              Најдени дуќани во база: {previewMatched.length}
            </div>
            <button
              type="button"
              onClick={handleEnterCreateEditor}
              className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-extrabold inline-flex items-center gap-1.5"
            >
              Отвори за уредување
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (screen === 'create_new_manual') {
    return (
      <div className="space-y-4 text-base">
        {renderHeader('Креирај нова рута', 'create_select')}

        <form
          onSubmit={handleAddManualStoreToNewRoute}
          className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={manualComm}
              onChange={(e) => setManualComm(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white font-medium"
            >
              <option value="">Комерцијалист</option>
              {commercialistsList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={manualDay}
              onChange={(e) => setManualDay(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white font-medium"
            >
              <option value="">Ден</option>
              {daysList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Име на дуќан *"
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white font-medium"
            />

            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Шифра (може празно)"
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            />

            <input
              type="tel"
              value={manualPhone}
              onChange={(e) => setManualPhone(e.target.value)}
              placeholder="Телефон (може празно)"
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            />

            <input
              type="number"
              min={1}
              value={manualOrderPos}
              onChange={(e) => setManualOrderPos(e.target.value)}
              placeholder="Редослед (на пр. 1, 2, 3...)"
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={manualLocation}
              onChange={(e) => setManualLocation(e.target.value)}
              placeholder="Локација: координати, линк или празно"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            />
            <button
              type="button"
              disabled={manualGpsLoading}
              onClick={handleCaptureManualGps}
              className="px-3.5 py-2 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <Crosshair className="w-4 h-4" />
              {manualGpsLoading ? 'GPS...' : 'Земи GPS'}
            </button>
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-extrabold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Додади дуќан во рутата
            </button>
          </div>
        </form>

        {manualDraftStoreIds.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-base font-bold text-slate-900">
                Додадени дуќани ({manualDraftStoreIds.length})
              </div>
              <button
                type="button"
                onClick={handleSaveAndActivateManualRoute}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-extrabold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                Зачувај и активирај рута
              </button>
            </div>

            <div className="space-y-1.5">
              {manualDraftStoreIds.map((id, idx) => {
                const st = storeById.get(id);
                if (!st) return null;
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 bg-slate-50 text-sm"
                  >
                    <div className="min-w-0 flex-1 truncate">
                      <span className="font-extrabold text-blue-800 mr-2">
                        #{idx + 1}
                      </span>
                      <span className="font-bold text-slate-900">
                        [{st.code || 'Без шифра'}] {st.name}
                      </span>
                      {st.phone ? ` • ${st.phone}` : ''}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setManualDraftStoreIds((prev) =>
                          prev.filter((x) => x !== id)
                        )
                      }
                      className="p-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 text-base">
      {renderHeader('2. Креирај рута — Уредување', 'create_select')}
      {fullRouteModal}

      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-base font-bold text-slate-900">
            Дуќани во групата ({createPoolIds.length}) • Селектирани:{' '}
            {createSelectedIds.length}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCreateSelectAll}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              Селектирај сè
            </button>
            <button
              type="button"
              onClick={handleCreateDeselectAll}
              className="px-3.5 py-1.5 rounded-xl bg-slate-200 text-slate-800 text-xs font-bold"
            >
              Отселектирај сè
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={createSearchInput}
              onChange={(e) => setCreateSearchInput(e.target.value)}
              placeholder="Додади дуќан по шифра или име..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          {createSearchMatches.length > 0 && (
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50">
              {createSearchMatches.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleAddStoreToCreate(st)}
                  className="w-full px-3 py-2 text-left text-sm flex items-center justify-between hover:bg-blue-50"
                >
                  <span className="font-semibold text-slate-800 truncate">
                    [{st.code || '—'}] {st.name || 'Дуќан'}
                  </span>
                  <span className="text-xs font-bold text-blue-700 inline-flex items-center gap-1 shrink-0 ml-2">
                    <Plus className="w-3.5 h-3.5" />
                    Додади
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
          {createPoolIds.map((id) => {
            const st = storeById.get(id);
            if (!st) return null;
            const checked = createSelectedIds.includes(id);
            return (
              <label
                key={id}
                className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleCreateStore(id)}
                  className="w-4 h-4 rounded border-slate-300"
                />
                <span className="font-bold text-slate-900 truncate">
                  [{st.code || '—'}] {st.name || 'Дуќан'}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-base font-bold text-slate-900">
              Редослед на постојана рута ({createSelectedIds.length})
            </div>
            <div className="text-xs text-slate-500">
              Внеси бројка за да го смениш редоследот
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleApplySuggestedOrderToCreate}
              disabled={createSelectedIds.length <= 1}
              className="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Sparkles className="w-4 h-4" />
              Предлог рута
            </button>
            <button
              type="button"
              onClick={() => setFullRouteMapIds(createSelectedIds)}
              disabled={createSelectedIds.length === 0}
              className="px-3.5 py-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <MapIcon className="w-4 h-4" />
              Види ја целата рута
            </button>
            <button
              type="button"
              onClick={handleSavePermanentOnly}
              className="px-3.5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              Зачувај рута
            </button>
            <button
              type="button"
              onClick={handleActivateCreatedRoute}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              Активирај рута
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {createSelectedIds.map((id, idx) => {
            const st = storeById.get(id);
            if (!st) return null;
            const posVal =
              idx in createPosDrafts ? createPosDrafts[idx] : String(idx + 1);

            return (
              <div
                key={`${id}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 bg-slate-50"
              >
                <div className="min-w-0 flex-1 flex items-center gap-2.5">
                  <input
                    type="number"
                    min={1}
                    max={createSelectedIds.length}
                    value={posVal}
                    onChange={(e) =>
                      applyCreatePositionChange(idx, e.target.value)
                    }
                    onBlur={() =>
                      setCreatePosDrafts((prev) => {
                        const next = { ...prev };
                        delete next[idx];
                        return next;
                      })
                    }
                    className="w-14 rounded-lg border border-blue-300 bg-white px-1.5 py-1 text-center text-base font-extrabold text-blue-800 shrink-0"
                  />
                  <span className="text-sm font-bold text-slate-900 truncate">
                    [{st.code || '—'}] {st.name || 'Дуќан'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => toggleCreateStore(id)}
                  className="p-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
