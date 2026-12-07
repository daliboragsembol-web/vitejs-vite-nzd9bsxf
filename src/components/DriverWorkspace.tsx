TypeScript
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Camera,
  Plus,
  Trash2,
  LogOut,
  RefreshCw,
  Navigation,
  MapPin,
  CheckCircle2,
  Map as MapIcon,
  X,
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

const ROUTE_CHUNK_SIZE = 9;

const DELAY_REASONS: DelayReasonType[] = [
  'Не ја сака робата',
  'Нема пари',
  'Затворен дуќан',
  'Погрешна локација',
  'Останато',
];

const DELAY_EXPLANATIONS: Record<DelayReasonType, string> = {
  'Не ја сака робата': 'Купувачот одбива прием на дел или цела нарачка.',
  'Нема пари': 'Нема готовина / средства за плаќање при испорака.',
  'Затворен дуќан': 'Објектот е затворен во моментот на посета.',
  'Погрешна локација': 'Адресата или координатите не се совпаѓаат со терен.',
  'Останато': 'Друга причина (задолжително наведи кратко објаснување).',
};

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

const WEEKDAYS = [
  'Понеделник',
  'Вторник',
  'Среда',
  'Четврток',
  'Петок',
  'Сабота',
  'Недела',
];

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
    Math.abs(lng) <= 180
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
          driverKey.toLowerCase() &&
        Array.isArray(r.stops) &&
        r.isActive !== false
    );
    return mine.find((r) => r.isActive) || mine[0] || null;
  }, [safeRoutes, driverKey]);

  const [screen, setScreen] = useState<DriverScreen>('menu');
  const [draftStoreIds, setDraftStoreIds] = useState<string[]>([]);
  const [positionDrafts, setPositionDrafts] = useState<Record<number, string>>(
    {}
  );
  const [singleInput, setSingleInput] = useState('');

  const [selectedComm, setSelectedComm] = useState('');
  const [selectedDay, setSelectedDay] = useState('');
  const [selectedCity, setSelectedCity] = useState('');
  const [addedBatches, setAddedBatches] = useState<string[]>([]);

  const [photoPreview, setPhotoPreview] = useState('');
  const [photoCodes, setPhotoCodes] = useState('');

  const [inspectedStoreId, setInspectedStoreId] = useState<string | null>(null);
  const [lastTapId, setLastTapId] = useState<string | null>(null);
  const [lastTapTime, setLastTapTime] = useState<number>(0);

  const [fullRouteMapIds, setFullRouteMapIds] = useState<string[] | null>(
    null
  );
  const [navBatchIndex, setNavBatchIndex] = useState<number>(0);
  const [navStarted, setNavStarted] = useState<boolean>(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);

  useEffect(() => {
    setNavBatchIndex(0);
    setNavStarted(false);
  }, [activeRoute?.id, activeRoute?.stops?.length]);

  const storeById = useMemo(() => {
    const map = new Map<string, StoreRecord>();
    safeStores.forEach((s) => {
      if (s.id) map.set(String(s.id), s);
    });
    return map;
  }, [safeStores]);

  const todayNotesMap = useMemo(() => {
    const today = getTodayDateKey();
    const map = new Map<string, string>();
    safeNotes.forEach((n) => {
      if (n.dateKey === today && String(n.noteText || '').trim()) {
        map.set(String(n.storeId), String(n.noteText).trim());
      }
    });
    return map;
  }, [safeNotes]);

  const getStoreNote = (st?: StoreRecord, storeId?: string) => {
    const id = String(storeId || st?.id || '');
    const parts = [
      String((st as any)?.adminNote || '').trim(),
      todayNotesMap.get(id) || '',
    ].filter(Boolean);
    return Array.from(new Set(parts)).join(' • ');
  };

  const hasStoreOrder = (st: any, storeId?: string) => {
    const id = String(storeId || st?.id || '');
    if (
      st?.hasOrder === true ||
      st?.isOrdered === true ||
      Boolean(st?.orderId) ||
      Boolean(st?.orderNumber) ||
      Number(st?.orderAmount || st?.orderTotal || 0) > 0
    ) {
      return true;
    }
    const combinedText = `${todayNotesMap.get(id) || ''} ${String(
      st?.adminNote || ''
    )} ${String(st?.orderNote || '')} ${String(st?.status || '')}`.toLowerCase();
    return (
      combinedText.includes('нарач') ||
      combinedText.includes('фактур') ||
      combinedText.includes('роба') ||
      combinedText.includes('order')
    );
  };

  const commercialistsList = useMemo(() => {
    const set = new Set<string>();
    safeStores.forEach((s: any) => {
      const c = String(
        s.commercialist || s.commName || s.salesRep || s.agent || ''
      ).trim();
      if (c) set.add(c);
    });
    safeNotes.forEach((n: any) => {
      const c = String(n.commercialist || n.createdBy || '').trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [safeStores, safeNotes]);

  const daysList = useMemo(() => {
    const set = new Set<string>(WEEKDAYS);
    safeStores.forEach((s: any) => {
      const d = String(s.day || s.visitDay || s.routeDay || '').trim();
      if (d) set.add(d);
    });
    return Array.from(set);
  }, [safeStores]);

  const citiesList = useMemo(() => {
    const set = new Set<string>();
    safeStores.forEach((s: any) => {
      const city = String(
        s.city || s.municipality || s.region || s.route || ''
      ).trim();
      if (city) set.add(city);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [safeStores]);

  const filteredStores = useMemo(() => {
    const hasFilter = Boolean(selectedComm || selectedDay || selectedCity);
    if (!hasFilter) return [];

    return safeStores.filter((s: any) => {
      const comm = String(
        s.commercialist || s.commName || s.salesRep || s.agent || ''
      )
        .trim()
        .toLowerCase();
      const day = String(s.day || s.visitDay || s.routeDay || '')
        .trim()
        .toLowerCase();
      const city = String(
        s.city || s.municipality || s.region || s.route || ''
      )
        .trim()
        .toLowerCase();

      if (selectedComm && comm !== selectedComm.trim().toLowerCase()) {
        return false;
      }
      if (selectedDay && day && day !== selectedDay.trim().toLowerCase()) {
        return false;
      }
      if (selectedCity && !city.includes(selectedCity.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [safeStores, selectedComm, selectedDay, selectedCity]);

  const openCreate = () => {
    setDraftStoreIds([]);
    setPositionDrafts({});
    setAddedBatches([]);
    setPhotoPreview('');
    setPhotoCodes('');
    setInspectedStoreId(null);
    setScreen('create');
  };

  const openEditActive = () => {
    if (!activeRoute) {
      openCreate();
      return;
    }
    setDraftStoreIds(activeRoute.stops.map((st) => String(st.storeId)));
    setPositionDrafts({});
    setAddedBatches([]);
    setPhotoPreview('');
    setPhotoCodes('');
    setInspectedStoreId(null);
    setScreen('create');
  };

  const addStoreId = (id: string) => {
    const clean = String(id || '');
    if (!clean) return;
    setDraftStoreIds((prev) => {
      if (prev.includes(clean)) return prev;
      setPositionDrafts({});
      return [...prev, clean];
    });
  };

  const toggleDraftStore = (id: string) => {
    const clean = String(id || '');
    if (!clean) return;
    setDraftStoreIds((prev) => {
      setPositionDrafts({});
      return prev.includes(clean)
        ? prev.filter((x) => x !== clean)
        : [...prev, clean];
    });
  };

  const addCurrentGroupToRoute = () => {
    if (!filteredStores.length) {
      onNotify('error', 'Нема дуќани за избраниот ден/рута.');
      return;
    }
    const label = [
      selectedComm || 'Сите комерцијалисти',
      selectedDay || 'Сите денови',
      selectedCity || '',
    ]
      .filter(Boolean)
      .join(' • ');

    setDraftStoreIds((prev) => {
      const set = new Set(prev);
      filteredStores.forEach((s) => {
        if (s.id) set.add(String(s.id));
      });
      return Array.from(set);
    });
    setPositionDrafts({});

    setAddedBatches((prev) =>
      prev.includes(label) ? prev : [...prev, label]
    );
    onNotify(
      'success',
      `Додадена група „${label}“ (${filteredStores.length} дуќани). Можеш да додадеш и друг ден/рута.`
    );
  };

  const selectOnlyWithOrder = () => {
    const withOrder = filteredStores.filter((s) => hasStoreOrder(s, s.id));
    if (!withOrder.length) {
      onNotify(
        'error',
        'Во тековната група не се означени дуќани со нарачка — селектирај ги рачно оние што имаат нарачка.'
      );
      return;
    }
    setDraftStoreIds((prev) => {
      const set = new Set(prev);
      withOrder.forEach((s) => {
        if (s.id) set.add(String(s.id));
      });
      return Array.from(set);
    });
    setPositionDrafts({});
    onNotify(
      'success',
      `Селектирани ${withOrder.length} дуќани што имаат нарачка.`
    );
  };

  const selectAllFiltered = () => {
    if (!filteredStores.length) return;
    setDraftStoreIds((prev) => {
      const set = new Set(prev);
      filteredStores.forEach((s) => {
        if (s.id) set.add(String(s.id));
      });
      return Array.from(set);
    });
    setPositionDrafts({});
    onNotify(
      'success',
      `Селектирани ${filteredStores.length} дуќани во рутата.`
    );
  };

  const deselectAllFiltered = () => {
    if (!filteredStores.length) return;
    const removeSet = new Set(filteredStores.map((s) => String(s.id)));
    setDraftStoreIds((prev) => prev.filter((id) => !removeSet.has(id)));
    setPositionDrafts({});
    onNotify('success', 'Отселектирани дуќаните од тековниот филтер.');
  };

  const matchingSearchStores = useMemo(() => {
    const q = singleInput.trim().toLowerCase();
    if (!q) return [];
    return safeStores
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
  }, [safeStores, singleInput]);

  const handleAddSingle = (targetStore?: StoreRecord) => {
    if (targetStore) {
      addStoreId(String(targetStore.id));
      setSingleInput('');
      onNotify('success', `Додаден: ${targetStore.name || targetStore.code}`);
      return;
    }

    const q = singleInput.trim().toLowerCase();
    if (!q) return;
    const found = safeStores.find(
      (s) =>
        String(s.code || '').trim().toLowerCase() === q ||
        String(s.code || '')
          .trim()
          .replace(/^0+/, '')
          .toLowerCase() === q.replace(/^0+/, '') ||
        String(s.name || '')
          .toLowerCase()
          .includes(q)
    );
    if (!found) {
      onNotify('error', `Не е најден дуќан: ${singleInput}`);
      return;
    }
    addStoreId(String(found.id));
    setSingleInput('');
    onNotify('success', `Додаден: ${found.name || found.code}`);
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
          String(s.code || '')
            .trim()
            .replace(/^0+/, '')
            .toLowerCase() === code.replace(/^0+/, '')
      );
      if (found) {
        addStoreId(String(found.id));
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

  const suggestDrivingOrder = () => {
    if (draftStoreIds.length < 2) return;

    const enriched = draftStoreIds.map((id, index) => {
      const st: any = storeById.get(id);
      const city = String(
        st?.city || st?.municipality || st?.region || st?.route || ''
      )
        .trim()
        .toLowerCase();
      const coords = parseLatLng(st);
      const lat = coords?.lat || 0;
      const lng = coords?.lng || 0;
      return { id, index, st, city, lat, lng };
    });

    enriched.sort((a, b) => {
      if (a.city !== b.city) return a.city.localeCompare(b.city);
      if (a.lat && b.lat && a.lat !== b.lat) return a.lat - b.lat;
      if (a.lng && b.lng && a.lng !== b.lng) return a.lng - b.lng;
      return String(a.st?.code || '').localeCompare(String(b.st?.code || ''));
    });

    setDraftStoreIds(enriched.map((x) => x.id));
    setPositionDrafts({});
    onNotify(
      'success',
      'Применет предлог редослед за возење. Можеш да го прилагодиш.'
    );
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

    const parts = [
      st.address,
      st.name,
      st.city || st.route,
      'North Macedonia',
    ]
      .map((x) => String(x || '').trim())
      .filter(Boolean);
    return parts.join(', ');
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

  const launchExternalUrl = (url: string) => {
    if (!url) return;
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      window.location.href = url;
    }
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
      onNotify('error', 'Нема дуќани во рутата за навигација.');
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

  const applyStopPositionChange = (fromIdx: number, rawValue: string) => {
    const clean = rawValue.replace(/[^\d]/g, '');
    setPositionDrafts((prev) => ({ ...prev, [fromIdx]: clean }));

    if (!clean) return;
    const parsed = Number.parseInt(clean, 10);
    if (Number.isNaN(parsed)) return;

    const total = draftStoreIds.length;
    if (total <= 1) return;

    const clampedTargetIdx = Math.max(0, Math.min(total - 1, parsed - 1));
    if (clampedTargetIdx === fromIdx) {
      setPositionDrafts({});
      return;
    }

    const copy = [...draftStoreIds];
    const [movedItem] = copy.splice(fromIdx, 1);
    copy.splice(clampedTargetIdx, 0, movedItem);

    setDraftStoreIds(copy);
    setPositionDrafts({});
    onNotify(
      'success',
      `Поместено на позиција #${clampedTargetIdx + 1} — редоследот е пренумериран.`
    );
  };

  const handlePositionBlur = (idx: number) => {
    setPositionDrafts((prev) => {
      if (!(idx in prev)) return prev;
      const next = { ...prev };
      delete next[idx];
      return next;
    });
  };

  const removeStop = (idx: number) => {
    setDraftStoreIds((prev) => prev.filter((_, i) => i !== idx));
    setPositionDrafts({});
  };

  const handleThinRowTap = (storeId: string) => {
    const now = Date.now();
    if (lastTapId === storeId && now - lastTapTime < 420) {
      setInspectedStoreId(storeId);
      setLastTapId(null);
      setLastTapTime(0);
    } else {
      setLastTapId(storeId);
      setLastTapTime(now);
    }
  };

  const handleSaveRoute = () => {
    if (!draftStoreIds.length) {
      onNotify('error', 'Додади барем еден дуќан.');
      return;
    }

    const oldMap = new Map<string, DriverRouteStop>();
    if (activeRoute) {
      activeRoute.stops.forEach((st) => oldMap.set(String(st.storeId), st));
    }

    const stops: DriverRouteStop[] = draftStoreIds.map((storeId) => {
      const old = oldMap.get(String(storeId));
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
    setNavBatchIndex(0);
    setNavStarted(false);
    onNotify('success', 'Рутата е зачувана.');
    setScreen('active');
  };

  const handleFinishEntireRoute = () => {
    if (!activeRoute) return;
    const unresolvedCount = activeRoute.stops.filter(
      (st) => !isStopResolved(st)
    ).length;

    if (unresolvedCount > 0) {
      onNotify(
        'error',
        `Има уште ${unresolvedCount} незавршени дуќани. Означи „Завршено“ или „Одложено“ за сите пред да ја завршиш рутата.`
      );
      return;
    }

    onSaveRoute({
      ...activeRoute,
      updatedAt: Date.now(),
      isActive: false,
    });
    setNavBatchIndex(0);
    setNavStarted(false);
    onNotify('success', 'Целата рута е успешно завршена!');
    setScreen('menu');
  };

  const updateStop = (storeId: string, patch: Partial<DriverRouteStop>) => {
    if (!activeRoute) return;
    onSaveRoute({
      ...activeRoute,
      updatedAt: Date.now(),
      stops: activeRoute.stops.map((st) =>
        String(st.storeId) === String(storeId) ? { ...st, ...patch } : st
      ),
    });
  };

  const isStopResolved = (stop: DriverRouteStop) => {
    if (stop.deliveryStatus === 'completed') return true;
    if (stop.deliveryStatus === 'delayed') {
      if (!stop.delayReason) return false;
      if (
        stop.delayReason === 'Останато' &&
        !String(stop.delayNote || '').trim()
      ) {
        return false;
      }
      return true;
    }
    return false;
  };

  const handleNavigateStop = (stop: DriverRouteStop, idx: number) => {
    if (idx > 0 && activeRoute) {
      const prevStop = activeRoute.stops[idx - 1];
      if (!isStopResolved(prevStop)) {
        const prevStore = storeById.get(String(prevStop.storeId));
        onNotify(
          'error',
          `Прво означи „Завршено“ или „Одложено“ (со причина) за дуќанот #${idx} (${
            prevStore?.name || prevStore?.code || 'претходен дуќан'
          }) пред да одиш на следниот.`
        );
        return;
      }
    }

    const url = buildSingleStopMapsUrl(String(stop.storeId));
    if (!url) {
      onNotify('error', 'Нема локација за избраниот дуќан.');
      return;
    }
    launchExternalUrl(url);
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
    if (!fullRouteMapIds || !mapContainerRef.current) return;

    const validCoords = mapPoints
      .filter((p) => p.coords)
      .map((p) => [p.coords!.lat, p.coords!.lng] as [number, number]);

    if (validCoords.length === 0) return;

    let cancelled = false;

    ensureLeafletLoaded()
      .then((L) => {
        if (cancelled || !mapContainerRef.current || !L) return;

        if (mapInstanceRef.current) {
          mapInstanceRef.current.remove();
          mapInstanceRef.current = null;
        }

        const map = L.map(mapContainerRef.current, {
          zoomControl: true,
        });
        mapInstanceRef.current = map;

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap',
          maxZoom: 19,
        }).addTo(map);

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

        setTimeout(() => {
          map.invalidateSize();
        }, 120);
      })
      .catch(() => {
        // Ако нема пристап до Leaflet, останува редоследот на точки
      });

    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [fullRouteMapIds, mapPoints]);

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
              Преглед на сите точки и редоследот на движење во апликацијата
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
              className="w-full h-80 sm:h-96 rounded-xl border border-slate-200 bg-slate-100 z-0"
            />
          ) : (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-sm text-amber-950 font-medium">
              Нема внесени GPS координати за точките — подолу е прикажан
              целосниот редослед на сите точки во рутата.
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

  const inspectedStore: any = inspectedStoreId
    ? storeById.get(inspectedStoreId)
    : null;

  const topBar = (title: string, canBack: boolean) => (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 className="text-lg font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500">Шофер: {driverKey}</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isSyncing}
          className="px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-sm font-semibold inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-4 h-4" />
          Освежи
        </button>
        {canBack && (
          <button
            type="button"
            onClick={() => setScreen('menu')}
            className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold"
          >
            Назад
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-700 text-sm font-bold inline-flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          Одлогирај се
        </button>
      </div>
    </div>
  );

  const detailsModal = inspectedStore ? (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={() => setInspectedStoreId(null)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-4 space-y-3 text-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
          <div>
            <div className="text-base font-bold text-slate-900">
              {inspectedStore.name || 'Дуќан'} ({inspectedStore.code || '—'})
            </div>
            <div className="text-slate-500">
              {inspectedStore.city || inspectedStore.route || ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setInspectedStoreId(null)}
            className="px-3 py-1 rounded-lg bg-slate-100 font-bold text-slate-700"
          >
            Затвори
          </button>
        </div>

        <div className="space-y-1.5 text-slate-700">
          {inspectedStore.phone && (
            <div>
              <strong>Телефон:</strong> {inspectedStore.phone}
            </div>
          )}
          {(inspectedStore.location || inspectedStore.address) && (
            <div className="break-all">
              <strong>Локација / Адреса:</strong>{' '}
              {inspectedStore.location || inspectedStore.address}
            </div>
          )}
          {getStoreNote(inspectedStore, inspectedStore.id) && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-amber-950">
              <strong>Забелешка:</strong>{' '}
              {getStoreNote(inspectedStore, inspectedStore.id)}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => {
              const url = buildSingleStopMapsUrl(String(inspectedStore.id));
              if (!url) {
                onNotify('error', 'Нема локација за избраниот дуќан.');
                return;
              }
              launchExternalUrl(url);
            }}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold inline-flex items-center gap-1.5"
          >
            <Navigation className="w-4 h-4" />
            Навигација до дуќан
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (screen === 'menu') {
    return (
      <div className="space-y-4">
        {topBar('Шофер — Главно мени', false)}
        {fullRouteModal}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={openCreate}
            className="p-5 rounded-2xl bg-white border border-slate-200 text-left space-y-1 hover:border-blue-400"
          >
            <div className="text-base font-bold text-blue-700">
              1. Креирај рута
            </div>
            <div className="text-sm text-slate-500">
              Собирање рути/денови, нарачки и креирање рута
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('active')}
            className="p-5 rounded-2xl bg-white border border-slate-200 text-left space-y-1 hover:border-emerald-400"
          >
            <div className="text-base font-bold text-emerald-700">
              2. Активна рута ({activeRoute?.stops.length || 0})
            </div>
            <div className="text-sm text-slate-500">
              Навигација дуќан по дуќан, Завршено / Одложено
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('load')}
            className="p-5 rounded-2xl bg-white border border-slate-200 text-left space-y-1 hover:border-amber-400"
          >
            <div className="text-base font-bold text-amber-800">
              3. Утовар комбе
            </div>
            <div className="text-sm text-slate-500">
              Обратен редослед (последниот дуќан е прв)
            </div>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="p-5 rounded-2xl bg-white border border-rose-200 text-left space-y-1 hover:bg-rose-50/40"
          >
            <div className="text-base font-bold text-rose-700">
              4. Одлогирај се / Назад
            </div>
            <div className="text-sm text-slate-500">Излез од профилот</div>
          </button>
        </div>
      </div>
    );
  }

  if (screen === 'create') {
    const orderCountInFiltered = filteredStores.filter((s) =>
      hasStoreOrder(s, s.id)
    ).length;

    return (
      <div className="space-y-4 text-base">
        {topBar('Креирај рута', true)}
        {detailsModal}
        {fullRouteModal}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-lg font-bold text-slate-900">
                Избор на рути / денови со нарачка
              </div>
              <div className="text-sm text-slate-600">
                Одбери рута/ден (пр. Тања • Понеделник), додади ја, па потоа
                одбери Вторник и додади ја на истата рута.
              </div>
            </div>
            <div className="px-3.5 py-1.5 rounded-xl bg-blue-50 text-blue-800 text-base font-extrabold">
              Избрани за рута: {draftStoreIds.length}
            </div>
          </div>

          {addedBatches.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {addedBatches.map((b) => (
                <span
                  key={b}
                  className="px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-bold"
                >
                  + {b}
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={selectedComm}
              onChange={(e) => setSelectedComm(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white font-medium"
            >
              <option value="">Сите комерцијалисти</option>
              {commercialistsList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white font-medium"
            >
              <option value="">Сите денови</option>
              {daysList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white font-medium"
            >
              <option value="">Сите градови / реони</option>
              {citiesList.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          {(selectedComm || selectedDay || selectedCity) && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-base font-bold text-slate-800">
                  Дуќани во група: {filteredStores.length} (со нарачка:{' '}
                  {orderCountInFiltered})
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={addCurrentGroupToRoute}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold"
                  >
                    + Додади ја оваа рута/ден
                  </button>
                  <button
                    type="button"
                    onClick={selectOnlyWithOrder}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-sm font-bold"
                  >
                    Селектирај со нарачка
                  </button>
                  <button
                    type="button"
                    onClick={selectAllFiltered}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold"
                  >
                    Селектирај ги сите
                  </button>
                  <button
                    type="button"
                    onClick={deselectAllFiltered}
                    className="px-3.5 py-2 rounded-xl bg-slate-200 text-slate-800 text-sm font-bold"
                  >
                    Отселектирај ги сите
                  </button>
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {filteredStores.length === 0 ? (
                  <div className="p-4 text-base text-slate-500 text-center">
                    Нема дуќани за избраниот филтер.
                  </div>
                ) : (
                  filteredStores.map((st) => {
                    const checked = draftStoreIds.includes(String(st.id));
                    const note = getStoreNote(st, st.id);
                    const hasOrder = hasStoreOrder(st, st.id);
                    return (
                      <label
                        key={st.id}
                        className="flex items-start gap-3 px-3.5 py-2.5 text-base cursor-pointer hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDraftStore(String(st.id))}
                          className="mt-1 w-4 h-4 rounded border-slate-300"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                            <span>
                              [{st.code || '—'}] {st.name || 'Дуќан'}
                            </span>
                            {hasOrder && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                                Нарачка
                              </span>
                            )}
                          </div>
                          {note && (
                            <div className="text-sm text-amber-800">
                              Забелешка: {note}
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-base font-bold text-slate-800">
              Додади поединечен дуќан (шифра или име)
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={singleInput}
                onChange={(e) => setSingleInput(e.target.value)}
                placeholder="Внеси шифра или име на дуќан..."
                className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-base"
              />
              <button
                type="button"
                onClick={() => handleAddSingle()}
                className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-base font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Додади
              </button>
            </div>

            {matchingSearchStores.length > 0 && (
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50">
                {matchingSearchStores.map((st) => {
                  const already = draftStoreIds.includes(String(st.id));
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleAddSingle(st)}
                      className="w-full px-3.5 py-2 text-left text-base flex items-center justify-between hover:bg-blue-50"
                    >
                      <span className="truncate font-semibold text-slate-800">
                        [{st.code || '—'}] {st.name || 'Дуќан'}
                      </span>
                      <span className="text-sm font-bold text-blue-700 shrink-0 ml-2">
                        {already ? 'Во рута' : '+ Додади'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold cursor-pointer">
              <Camera className="w-4 h-4" />
              Сликај дуќани (камера)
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
                  alt="Слика од дуќани"
                  className="max-h-44 rounded-xl border border-slate-200"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={photoCodes}
                    onChange={(e) => setPhotoCodes(e.target.value)}
                    placeholder="Шифри од слика..."
                    className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-base"
                  />
                  <button
                    type="button"
                    onClick={handleAddPhotoCodes}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-bold"
                  >
                    Внеси шифри
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-base font-bold text-slate-800">
              Вкупно избрани дуќани: {draftStoreIds.length}
            </div>
            <button
              type="button"
              onClick={handleSaveRoute}
              disabled={draftStoreIds.length === 0}
              className="px-6 py-3 rounded-2xl bg-emerald-600 text-white text-base font-extrabold disabled:opacity-40"
            >
              Креирај рута ({draftStoreIds.length})
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-lg font-bold text-slate-900">
                Селектирани точки ({draftStoreIds.length} дуќани)
              </div>
              <div className="text-sm text-slate-500">
                Внеси нов број (пр. 7 наместо 15) и автоматски се прередуваат
                сите точки • Двоен допир за инфо
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={suggestDrivingOrder}
                disabled={draftStoreIds.length < 2}
                className="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-sm font-bold disabled:opacity-40"
              >
                Предлог возење
              </button>
              <button
                type="button"
                onClick={() => setFullRouteMapIds(draftStoreIds)}
                disabled={draftStoreIds.length === 0}
                className="px-3.5 py-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <MapIcon className="w-4 h-4" />
                Види ја целата рута
              </button>
              <button
                type="button"
                onClick={handleSaveRoute}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold"
              >
                Зачувај рута
              </button>
            </div>
          </div>

          {draftStoreIds.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-base text-slate-500">
              Селектирај или додади дуќани со нарачка за да ја креираш рутата.
            </div>
          ) : (
            <div className="space-y-1.5">
              {draftStoreIds.map((id, idx) => {
                const st = storeById.get(id);
                const code = st?.code || '—';
                const name = st?.name || 'Дуќан';
                const note = getStoreNote(st, id);
                const inputVal =
                  idx in positionDrafts ? positionDrafts[idx] : String(idx + 1);

                return (
                  <div
                    key={`${id}-${idx}`}
                    onClick={() => handleThinRowTap(id)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 bg-slate-50 hover:bg-blue-50/40 select-none"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-2.5">
                      <input
                        type="number"
                        min={1}
                        max={draftStoreIds.length}
                        value={inputVal}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          applyStopPositionChange(idx, e.target.value)
                        }
                        onBlur={() => handlePositionBlur(idx)}
                        aria-label={`Реден број за ${name}`}
                        className="w-16 rounded-lg border border-blue-300 bg-white px-2 py-1.5 text-center text-base font-extrabold text-blue-800 shrink-0"
                      />
                      <div className="min-w-0 flex-1 leading-snug">
                        <div className="text-base font-bold text-slate-900 truncate">
                          [{code}] {name}
                        </div>
                        {note && (
                          <div className="text-sm font-medium text-amber-800 truncate">
                            {note}
                          </div>
                        )}
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => removeStop(idx)}
                        aria-label="Избриши од рута"
                        className="p-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (screen === 'active') {
    const allStopIds = activeRoute
      ? activeRoute.stops.map((s) => String(s.storeId))
      : [];
    const resolvedCount = activeRoute
      ? activeRoute.stops.filter((s) => isStopResolved(s)).length
      : 0;
    const batches = getBatches(allStopIds);
    const hasMoreBatches = batches.length > 1 && navStarted;

    return (
      <div className="space-y-3 text-base">
        {topBar('Активна рута', true)}
        {detailsModal}
        {fullRouteModal}

        {!activeRoute || activeRoute.stops.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
            <p className="text-base text-slate-600">Нема активна рута.</p>
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white text-base font-bold"
            >
              Креирај рута
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200 p-3.5">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleStartOrContinueNavigation(allStopIds)}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-extrabold inline-flex items-center gap-1.5"
                >
                  <Navigation className="w-4 h-4" />
                  {hasMoreBatches
                    ? 'Продолжи со рутата'
                    : 'Пушти навигација'}
                </button>

                <button
                  type="button"
                  onClick={() => setFullRouteMapIds(allStopIds)}
                  className="px-3.5 py-2 rounded-xl bg-sky-50 text-sky-800 border border-sky-200 text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <MapIcon className="w-4 h-4" />
                  Види ја целата рута
                </button>

                <button
                  type="button"
                  onClick={openEditActive}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold"
                >
                  Измени рута
                </button>
              </div>

              <button
                type="button"
                onClick={handleFinishEntireRoute}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                Заврши цела рута ({resolvedCount}/{activeRoute.stops.length})
              </button>
            </div>

            {activeRoute.stops.map((stop, idx) => {
              const st = storeById.get(String(stop.storeId));
              const code = st?.code || '—';
              const name = st?.name || 'Дуќан';
              const note = getStoreNote(st, String(stop.storeId));
              const status = stop.deliveryStatus || 'pending';
              const prevLocked =
                idx > 0 && !isStopResolved(activeRoute.stops[idx - 1]);

              return (
                <div
                  key={`${stop.storeId}-${idx}`}
                  onClick={() => handleThinRowTap(String(stop.storeId))}
                  className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 space-y-2 text-sm select-none"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-bold text-slate-900 truncate">
                        {idx + 1}. [{code}] {name}
                      </div>
                      {note && (
                        <div className="text-xs font-medium text-amber-800 truncate">
                          Забелешка: {note}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={prevLocked}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleNavigateStop(stop, idx);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1 shrink-0 ${
                        prevLocked
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      <MapPin className="w-4 h-4" />
                      Навигација
                    </button>
                  </div>

                  {prevLocked && (
                    <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      За да добиеш навигација за овој дуќан, претходниот мора
                      да се означи како „Завршено“ или „Одложено“.
                    </div>
                  )}

                  <div
                    className="flex gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        updateStop(stop.storeId, {
                          deliveryStatus: 'completed',
                          delayReason: undefined,
                          delayNote: '',
                        })
                      }
                      className={`flex-1 py-2 rounded-xl font-bold ${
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
                      className={`flex-1 py-2 rounded-xl font-bold ${
                        status === 'delayed'
                          ? 'bg-amber-600 text-white'
                          : 'bg-amber-50 text-amber-900 border border-amber-200'
                      }`}
                    >
                      Одложено
                    </button>
                  </div>

                  {status === 'delayed' && (
                    <div
                      className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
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

                      <div className="text-xs text-rose-900">
                        {
                          DELAY_EXPLANATIONS[
                            (stop.delayReason ||
                              'Затворен дуќан') as DelayReasonType
                          ]
                        }
                      </div>

                      {stop.delayReason === 'Останато' && (
                        <input
                          type="text"
                          value={stop.delayNote || ''}
                          onChange={(e) =>
                            updateStop(stop.storeId, {
                              delayNote: e.target.value,
                            })
                          }
                          placeholder="Напиши причина зошто е одложен..."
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
    <div className="space-y-3 text-base">
      {topBar('Утовар комбе (обратен редослед)', true)}
      {detailsModal}
      {fullRouteModal}
      {reversed.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-base text-slate-600">
          Нема активна рута за утовар.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-1.5 text-sm">
          {reversed.map((stItem, idx) => {
            const st = storeById.get(String(stItem.storeId));
            const code = st?.code || '—';
            const name = st?.name || 'Дуќан';
            const note = getStoreNote(st, String(stItem.storeId));

            return (
              <div
                key={`${stItem.storeId}-${idx}`}
                onClick={() => handleThinRowTap(String(stItem.storeId))}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 bg-slate-50 select-none"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-base font-bold text-slate-900 truncate">
                    {idx + 1}. [{code}] {name}
                  </div>
                  {note && (
                    <div className="text-xs font-medium text-amber-800 truncate">
                      {note}
                    </div>
                  )}
                </div>
                <span className="text-slate-600 shrink-0 font-semibold">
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
