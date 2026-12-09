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
import { startUserGpsTracking } from '../utils/gpsTracker';
import type {
  AppUser,
  DriverRoutePlan,
  DriverRouteStop,
  DelayReasonType,
  CommercialistDeliveryNote,
} from '../App';
import { getTodayDateKey } from '../App';
import { parseLatLng, buildSuggestedOrder } from '../predlog-ruta/predlogRuta';
import {
  ROUTE_CHUNK_SIZE,
  RESOLVED_CACHE_KEY,
  buildSingleStopMapsUrl,
  buildBatchMapsUrl,
  getRouteBatches,
  launchExternalUrl,
  resolveMissingShortUrls,
} from '../navigacija/navigacija';
import { searchStoresWithBranches } from '../podruznici-i-sifri/podruzniciISifri';
import IzborPodruznicaLista from '../podruznici-i-sifri/IzborPodruznicaLista';

type DriverScreen = 'menu' | 'create' | 'active' | 'load';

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
  onRecordActivity?: (entry: any) => void;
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

function isInRegion(coords: { lat: number; lng: number } | null): boolean {
  if (!coords) return false;
  return (
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= 40.0 &&
    coords.lat <= 43.5 &&
    coords.lng >= 19.5 &&
    coords.lng <= 24.0
  );
}

function readCachedShortUrls(): Record<string, { lat: number; lng: number }> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(RESOLVED_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const clean: Record<string, { lat: number; lng: number }> = {};
    Object.keys(parsed || {}).forEach((k) => {
      if (isInRegion(parsed[k])) {
        clean[k] = parsed[k];
      }
    });
    return clean;
  } catch {
    return {};
  }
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
    document.body.appendChild(script);
  });
}

export default function DriverWorkspace({
  user,
  stores,
  driverRoutes,
  commNotes,
  isSyncing,
  onSaveRoute,
  onRecordActivity,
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
  const [resolvedShortUrls, setResolvedShortUrls] = useState<
    Record<string, { lat: number; lng: number }>
  >(readCachedShortUrls);
  const [isResolvingMapLinks, setIsResolvingMapLinks] =
    useState<boolean>(false);

  const [navBatchIndex, setNavBatchIndex] = useState<number>(0);
  const [navStarted, setNavStarted] = useState<boolean>(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersLayerRef = useRef<any>(null);
  const lastFetchedIdsRef = useRef<string>('');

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

  useEffect(() => {
    if (screen !== 'active' || !activeRoute || !onRecordActivity) return;

    const plannedStores = (activeRoute.stops || [])
      .map((st) => storeById.get(String(st.storeId)))
      .filter(Boolean);

    return startUserGpsTracking({
      username: driverKey,
      role: 'driver',
      plannedStores,
      onRecordActivity,
    });
  }, [screen, activeRoute, onRecordActivity, storeById, driverKey]);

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

  const matchingSearchInfo = useMemo(
    () => searchStoresWithBranches(safeStores, singleInput, 25),
    [safeStores, singleInput]
  );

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
      const matches = safeStores.filter(
        (s) =>
          String(s.code || '').trim().toLowerCase() === code ||
          String(s.code || '')
            .trim()
            .replace(/^0+/, '')
            .toLowerCase() === code.replace(/^0+/, '')
      );
      matches.forEach((found) => {
        if (!draftStoreIds.includes(String(found.id))) {
          addStoreId(String(found.id));
          added += 1;
        }
      });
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
    const optimized = buildSuggestedOrder(draftStoreIds, storeById);
    setDraftStoreIds(optimized);
    setPositionDrafts({});
    onNotify(
      'success',
      'Оптимизиран е редоследот за возење без непотребно враќање назад.'
    );
  };

  const handleStartOrContinueNavigation = async (storeIds: string[]) => {
    if (!storeIds.length) {
      onNotify('error', 'Нема дуќани во рутата за навигација.');
      return;
    }
    const batches = getRouteBatches(storeIds);
    const safeIdx = Math.min(navBatchIndex, batches.length - 1);
    const batchIds = batches[safeIdx] || [];

    await resolveMissingShortUrls(batchIds, storeById);
    setResolvedShortUrls(readCachedShortUrls());

    const url = buildBatchMapsUrl(batchIds, storeById);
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

  const handleNavigateStop = async (stop: DriverRouteStop, idx: number) => {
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

    await resolveMissingShortUrls([String(stop.storeId)], storeById);
    setResolvedShortUrls(readCachedShortUrls());

    const url = buildSingleStopMapsUrl(String(stop.storeId), storeById);
    if (!url) {
      onNotify('error', 'Нема локација за избраниот дуќан.');
      return;
    }
    launchExternalUrl(url);
  };

  const stableMapIdsKey = useMemo(
    () => (fullRouteMapIds ? fullRouteMapIds.join('||') : ''),
    [fullRouteMapIds]
  );

  useEffect(() => {
    if (!stableMapIdsKey) {
      lastFetchedIdsRef.current = '';
      setIsResolvingMapLinks(false);
      return;
    }
    if (lastFetchedIdsRef.current === stableMapIdsKey) return;
    lastFetchedIdsRef.current = stableMapIdsKey;

    const ids = stableMapIdsKey.split('||');
    let cancelled = false;
    setIsResolvingMapLinks(true);

    resolveMissingShortUrls(ids, storeById)
      .then(() => {
        if (!cancelled) {
          setResolvedShortUrls(readCachedShortUrls());
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsResolvingMapLinks(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [stableMapIdsKey]);

  const mapPoints = useMemo(() => {
    if (!stableMapIdsKey) return [];
    const ids = stableMapIdsKey.split('||');
    return ids.map((id, index) => {
      const st: any = storeById.get(String(id));
      const direct = parseLatLng(st);
      const loc = String(st?.location || '').trim();
      const cached = loc ? resolvedShortUrls[loc] || null : null;
      const candidate = isInRegion(direct)
        ? direct
        : isInRegion(cached)
        ? cached
        : null;

      return {
        index: index + 1,
        id: String(id),
        code: st?.code || '—',
        name: st?.name || 'Дуќан',
        city: st?.city || st?.route || '',
        coords: candidate,
      };
    });
  }, [stableMapIdsKey, storeById, resolvedShortUrls]);

  const pointsSignature = useMemo(
    () =>
      mapPoints
        .map((p) =>
          p.coords
            ? `${p.index}:${p.coords.lat.toFixed(5)},${p.coords.lng.toFixed(5)}`
            : ''
        )
        .filter(Boolean)
        .join(';'),
    [mapPoints]
  );

  useEffect(() => {
    if (!stableMapIdsKey) {
      if (markersLayerRef.current) {
        markersLayerRef.current.clearLayers();
        markersLayerRef.current = null;
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.off();
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    }
  }, [stableMapIdsKey]);

  useEffect(() => {
    if (!stableMapIdsKey || !mapContainerRef.current) return;

    const validCoords = mapPoints
      .filter((p) => p.coords)
      .map((p) => [p.coords!.lat, p.coords!.lng] as [number, number]);

    if (validCoords.length === 0) return;

    let cancelled = false;

    ensureLeafletLoaded()
      .then((L) => {
        if (cancelled || !mapContainerRef.current || !L) return;

        if (!mapInstanceRef.current) {
          const map = L.map(mapContainerRef.current, {
            zoomControl: true,
            fadeAnimation: false,
            zoomAnimation: false,
            markerZoomAnimation: false,
          });
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap',
            maxZoom: 19,
          }).addTo(map);
          mapInstanceRef.current = map;
          markersLayerRef.current = L.layerGroup().addTo(map);
        }

        const map = mapInstanceRef.current;
        const layerGroup = markersLayerRef.current || L.layerGroup().addTo(map);
        markersLayerRef.current = layerGroup;
        layerGroup.clearLayers();

        mapPoints.forEach((pt) => {
          if (!pt.coords) return;
          const badge = L.divIcon({
            className: 'custom-route-pin',
            html: `<div style="background:#1d4ed8;color:#fff;font-weight:800;font-size:13px;width:30px;height:30px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${pt.index}</div>`,
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          });

          L.marker([pt.coords.lat, pt.coords.lng], { icon: badge })
            .addTo(layerGroup)
            .bindPopup(
              `<strong>#${pt.index} [${pt.code}] ${pt.name}</strong><br/>${pt.city}`
            );
        });

        if (validCoords.length > 1) {
          const polyline = L.polyline(validCoords, {
            color: '#2563eb',
            weight: 4,
            opacity: 0.9,
          }).addTo(layerGroup);
          map.fitBounds(polyline.getBounds(), {
            padding: [32, 32],
            animate: false,
          });
        } else {
          map.setView(validCoords[0], 15, { animate: false });
        }
      })
      .catch(() => {
        // Ако нема пристап до Leaflet, останува редоследот на точки
      });

    return () => {
      cancelled = true;
    };
  }, [stableMapIdsKey, pointsSignature]);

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
              Прикажани на мапа:{' '}
              <b>{mapPoints.filter((p) => p.coords).length}</b> /{' '}
              {fullRouteMapIds.length}
              {isResolvingMapLinks && (
                <span className="ml-2 text-blue-600 font-bold">
                  (се вчитуваат скратените линкови...)
                </span>
              )}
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
              {isResolvingMapLinks
                ? 'Се вчитуваат локациите од линковите...'
                : 'Нема внесени GPS координати за точките — подолу е прикажан целосниот редослед на сите точки во рутата.'}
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
                      {!pt.coords && (
                        <span className="text-rose-600 text-xs font-bold ml-1.5">
                          {isResolvingMapLinks
                            ? '(се чита...)'
                            : '(нема локација)'}
                        </span>
                      )}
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

  const detailsModal = inspectedStore ? (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={() => setInspectedStoreId(null)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-lg font-bold text-slate-900">
          {inspectedStore.name || 'Дуќан'}
        </div>
        <div className="text-sm text-slate-600 space-y-1">
          <div>
            <b>Шифра:</b> {inspectedStore.code || 'нема'}
          </div>
          <div>
            <b>Град / Рута:</b>{' '}
            {inspectedStore.city || inspectedStore.route || 'нема'}
          </div>
          <div>
            <b>Адреса:</b> {inspectedStore.address || 'нема'}
          </div>
          <div>
            <b>Телефон:</b> {inspectedStore.phone || 'нема'}
          </div>
          {getStoreNote(inspectedStore, inspectedStore.id) && (
            <div className="text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5 mt-2">
              <b>Забелешка:</b>{' '}
              {getStoreNote(inspectedStore, inspectedStore.id)}
            </div>
          )}
        </div>
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={() => setInspectedStoreId(null)}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold"
          >
            Затвори
          </button>
        </div>
      </div>
    </div>
  ) : null;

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
          className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-700 text-sm font-semibold inline-flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          Одјави се
        </button>
      </div>
    </div>
  );

  if (screen === 'menu') {
    const activeCount = activeRoute?.stops?.length || 0;
    const loadedCount =
      activeRoute?.stops?.filter((s) => s.warehouseStatus === 'loaded')
        .length || 0;
    const doneCount =
      activeRoute?.stops?.filter((s) => s.deliveryStatus === 'completed')
        .length || 0;

    return (
      <div className="space-y-4">
        {topBar('Панел за шофер', false)}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={openCreate}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-2xl p-6 text-left shadow-sm transition-colors"
          >
            <div className="text-xl font-extrabold">Креирај рута</div>
            <div className="text-sm text-blue-100 mt-1">
              Бирај по комерцијалист, ден/рута, слика или шифра
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('active')}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl p-6 text-left shadow-sm transition-colors"
          >
            <div className="text-xl font-extrabold">Активна рута</div>
            <div className="text-sm text-emerald-100 mt-1">
              {activeCount > 0
                ? `${doneCount}/${activeCount} завршени • навигација и статус`
                : 'Нема активна рута'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('load')}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-2xl p-6 text-left shadow-sm transition-colors"
          >
            <div className="text-xl font-extrabold">Утовар</div>
            <div className="text-sm text-amber-950 mt-1">
              {activeCount > 0
                ? `${loadedCount}/${activeCount} утоварени за достава`
                : 'Нема рута за утовар'}
            </div>
          </button>
        </div>
        {fullRouteModal}
      </div>
    );
  }

  if (screen === 'load') {
    const stops = activeRoute?.stops || [];
    const reversedStopsForLoad = [...stops]
      .map((st, originalIdx) => ({ st, routeNumber: originalIdx + 1 }))
      .reverse();
    const loadedCount = stops.filter(
      (s) => s.warehouseStatus === 'loaded'
    ).length;

    return (
      <div className="space-y-4">
        {topBar('Утовар на роба за рута (обратен редослед)', true)}

        {!activeRoute || stops.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
            <div className="text-base font-bold text-slate-800">
              Нема активна рута за утовар.
            </div>
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold"
            >
              Креирај рута
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <div className="text-base font-bold text-slate-900">
                  Утоварено: {loadedCount} / {stops.length} дуќани
                </div>
                <div className="text-xs text-slate-500">
                  Редоследот е обратен од рутата — последниот дуќан за достава се товари прв.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScreen('active')}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold"
              >
                Оди на активна рута
              </button>
            </div>

            <div className="space-y-2">
              {reversedStopsForLoad.map(({ st, routeNumber }, loadIdx) => {
                const store: any = storeById.get(String(st.storeId));
                const isLoaded = st.warehouseStatus === 'loaded';
                const note = getStoreNote(store, st.storeId);

                return (
                  <div
                    key={`${st.storeId}-${routeNumber}`}
                    className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2 ${
                      isLoaded
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900">
                        {loadIdx + 1}. утовар (во рута #{routeNumber}) — [
                        {store?.code || '—'}] {store?.name || 'Дуќан'}
                      </div>
                      {note && (
                        <div className="text-sm text-amber-900 font-medium mt-0.5">
                          Забелешка: {note}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        updateStop(String(st.storeId), {
                          warehouseStatus: isLoaded ? 'pending' : 'loaded',
                        })
                      }
                      className={`px-4 py-2 rounded-xl text-sm font-bold ${
                        isLoaded
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-800 hover:bg-emerald-50'
                      }`}
                    >
                      {isLoaded ? 'Утоварено ✓' : 'Означи утоварено'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {fullRouteModal}
      </div>
    );
  }

  if (screen === 'create') {
    const draftSet = new Set(draftStoreIds);

    return (
      <div className="space-y-4">
        {topBar('Креирај / уреди рута', true)}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="text-base font-bold text-slate-900">
            1. Додај дуќан по шифра или име
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={singleInput}
              onChange={(e) => setSingleInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSingle();
                }
              }}
              placeholder="Шифра или име на дуќан..."
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-base bg-white"
            />
            <button
              type="button"
              onClick={() => handleAddSingle()}
              className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Додади
            </button>
          </div>

          {singleInput.trim() && (
            <IzborPodruznicaLista
              searchInfo={matchingSearchInfo}
              onSelectStore={(st) => handleAddSingle(st)}
              actionLabel="+ Додади"
            />
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="text-base font-bold text-slate-900">
            2. Додај дуќани од слика со шифри
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-bold inline-flex items-center gap-2 cursor-pointer">
              <Camera className="w-4 h-4" />
              Сликај / избери слика
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoFile}
                className="hidden"
              />
            </label>
          </div>

          {photoPreview && (
            <img
              src={photoPreview}
              alt="Слика со шифри"
              className="max-h-56 rounded-xl border border-slate-200 object-contain"
            />
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={photoCodes}
              onChange={(e) => setPhotoCodes(e.target.value)}
              placeholder="Внеси шифри од сликата (одвоени со запирка или празно место)..."
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-base bg-white"
            />
            <button
              type="button"
              onClick={handleAddPhotoCodes}
              className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold"
            >
              Додади шифри
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-base font-bold text-slate-900">
              3. Бирај по комерцијалист и ден / рута
            </div>
            {addedBatches.length > 0 && (
              <div className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                Додадени групи: {addedBatches.join(' | ')}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={selectedComm}
              onChange={(e) => setSelectedComm(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            >
              <option value="">-- Комерцијалист --</option>
              {commercialistsList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            >
              <option value="">-- Ден --</option>
              {daysList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            >
              <option value="">-- Град / Рута --</option>
              {citiesList.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          {filteredStores.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={addCurrentGroupToRoute}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-sm font-bold"
                >
                  Додај ја цела група ({filteredStores.length})
                </button>
                <button
                  type="button"
                  onClick={selectOnlyWithOrder}
                  className="px-3.5 py-2 rounded-xl bg-amber-100 text-amber-950 text-sm font-bold"
                >
                  Само со нарачка
                </button>
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="px-3.5 py-2 rounded-xl bg-emerald-100 text-emerald-950 text-sm font-bold"
                >
                  Селектирај ги сите
                </button>
                <button
                  type="button"
                  onClick={deselectAllFiltered}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold"
                >
                  Отселектирај ги сите
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {filteredStores.map((s: any) => {
                  const id = String(s.id);
                  const checked = draftSet.has(id);
                  const note = getStoreNote(s, id);
                  const hasOrder = hasStoreOrder(s, id);

                  return (
                    <label
                      key={id}
                      className={`flex items-start gap-3 p-3 cursor-pointer ${
                        checked ? 'bg-blue-50/60' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDraftStore(id)}
                        className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-600"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900">
                            [{s.code || '—'}] {s.name || 'Дуќан'}
                          </span>
                          {hasOrder && (
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              Нарачка
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {[s.commercialist, s.day, s.city || s.route]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                        {note && (
                          <div className="text-xs text-amber-900 font-medium mt-0.5">
                            Забелешка: {note}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-base font-bold text-slate-900">
              Редослед на рута ({draftStoreIds.length} дуќани)
            </div>
            <div className="flex flex-wrap gap-2">
              {draftStoreIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFullRouteMapIds([...draftStoreIds])}
                  className="px-3.5 py-2 rounded-xl bg-sky-50 text-sky-900 border border-sky-200 text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <MapIcon className="w-4 h-4" />
                  Види ја цела рута на мапа
                </button>
              )}
              {draftStoreIds.length > 1 && (
                <button
                  type="button"
                  onClick={suggestDrivingOrder}
                  className="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-900 text-sm font-bold"
                >
                  Предложи редослед за возење
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveRoute}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-extrabold"
              >
                Зачувај рута
              </button>
            </div>
          </div>

          {draftStoreIds.length === 0 ? (
            <div className="text-sm text-slate-500 py-4 text-center">
              Сè уште нема додадено дуќани во рутата.
            </div>
          ) : (
            <div className="space-y-1.5">
              {draftStoreIds.map((id, idx) => {
                const st: any = storeById.get(id);
                const note = getStoreNote(st, id);
                const posValue =
                  positionDrafts[idx] !== undefined
                    ? positionDrafts[idx]
                    : String(idx + 1);

                return (
                  <div
                    key={`${id}-${idx}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 flex items-center gap-2.5"
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Реден број за ${st?.name || 'дуќан'}`}
                      value={posValue}
                      onChange={(e) =>
                        applyStopPositionChange(idx, e.target.value)
                      }
                      onBlur={() => handlePositionBlur(idx)}
                      className="w-12 text-center rounded-lg border border-blue-300 bg-white px-1.5 py-1 text-sm font-extrabold text-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 truncate">
                        [{st?.code || '—'}] {st?.name || 'Дуќан'}
                      </div>
                      {note && (
                        <div className="text-xs text-amber-900 font-medium truncate">
                          Забелешка: {note}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => removeStop(idx)}
                      aria-label="Избриши од рута"
                      className="p-2 rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {fullRouteModal}
      </div>
    );
  }

  const stops = activeRoute?.stops || [];
  const stopStoreIds = stops.map((s) => String(s.storeId));
  const batches = getRouteBatches(stopStoreIds);
  const currentBatch = batches[navBatchIndex] || [];
  const hasMultipleBatches = batches.length > 1;

  const doneCount = stops.filter(
    (s) => s.deliveryStatus === 'completed'
  ).length;
  const delayedCount = stops.filter(
    (s) => s.deliveryStatus === 'delayed'
  ).length;
  const resolvedCount = stops.filter((s) => isStopResolved(s)).length;

  return (
    <div className="space-y-4">
      {topBar('Активна рута', true)}

      {!activeRoute || stops.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
          <div className="text-base font-bold text-slate-800">
            Немаш активна рута.
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold"
          >
            Креирај рута
          </button>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-800">
                Завршени: {doneCount} • Одложени: {delayedCount} • Вкупно:{' '}
                {stops.length}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFullRouteMapIds(stopStoreIds)}
                  className="px-3.5 py-2.5 rounded-xl bg-sky-50 text-sky-900 border border-sky-200 text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <MapIcon className="w-4 h-4" />
                  Види ја цела рута на мапа
                </button>
                <button
                  type="button"
                  onClick={openEditActive}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-bold"
                >
                  Уреди рута
                </button>
                <button
                  type="button"
                  onClick={() => handleStartOrContinueNavigation(stopStoreIds)}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold inline-flex items-center gap-2"
                >
                  <Navigation className="w-4 h-4" />
                  {hasMultipleBatches && navStarted
                    ? `Продолжи со рутата (дел ${navBatchIndex + 1}/${
                        batches.length
                      })`
                    : 'Навигација'}
                </button>
                <button
                  type="button"
                  onClick={handleFinishEntireRoute}
                  className={`px-4 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center gap-1.5 ${
                    resolvedCount === stops.length
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Заврши рута ({resolvedCount}/{stops.length})
                </button>
              </div>
            </div>

            {hasMultipleBatches && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs sm:text-sm text-amber-950 font-medium">
                Google Maps поддржува до {ROUTE_CHUNK_SIZE} точки по тура. Рутата
                е поделена на <b>{batches.length} дела</b> (тековен дел:{' '}
                <b>{currentBatch.length} точки</b>). По завршување на тековниот
                дел, притисни <b>„Продолжи со рутата“</b> за следните точки.
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            {stops.map((st, idx) => {
              const store: any = storeById.get(String(st.storeId));
              const note = getStoreNote(store, st.storeId);
              const isDone = st.deliveryStatus === 'completed';
              const isDelayed = st.deliveryStatus === 'delayed';

              if (isDone) {
                return (
                  <div
                    key={`${st.storeId}-${idx}`}
                    onClick={() => handleThinRowTap(String(st.storeId))}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs font-extrabold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                        #{idx + 1}
                      </span>
                      <span className="text-sm font-bold text-emerald-950 truncate">
                        [{store?.code || '—'}] {store?.name || 'Дуќан'}
                      </span>
                      <span className="text-xs font-semibold text-emerald-700 shrink-0">
                        - Завршено ✓
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateStop(String(st.storeId), {
                          deliveryStatus: 'pending',
                          delayReason: undefined,
                          delayNote: '',
                        });
                      }}
                      className="text-xs font-bold text-slate-600 hover:text-slate-900 underline shrink-0"
                    >
                      Врати
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={`${st.storeId}-${idx}`}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    isDelayed
                      ? 'bg-rose-50/40 border-rose-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-base font-extrabold text-slate-900">
                        #{idx + 1} [{store?.code || '—'}]{' '}
                        {store?.name || 'Дуќан'}
                      </div>
                      {(store?.address || store?.city) && (
                        <div className="text-sm text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            {[store?.address, store?.city]
                              .filter(Boolean)
                              .join(', ')}
                          </span>
                        </div>
                      )}
                      {note && (
                        <div className="mt-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-950 font-medium">
                          <b>Забелешка:</b> {note}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleNavigateStop(st, idx)}
                      className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Navigation className="w-4 h-4" />
                      Вози
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateStop(String(st.storeId), {
                          deliveryStatus: 'completed',
                          delayReason: undefined,
                          delayNote: '',
                        })
                      }
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                    >
                      Завршено
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateStop(String(st.storeId), {
                          deliveryStatus: 'delayed',
                          delayReason: st.delayReason || DELAY_REASONS[0],
                        })
                      }
                      className={`px-4 py-2 rounded-xl text-sm font-bold ${
                        isDelayed
                          ? 'bg-rose-600 text-white'
                          : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      Одложено
                    </button>
                  </div>

                  {isDelayed && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 space-y-2">
                      <div className="text-xs font-bold text-rose-900">
                        Причина за одложување:
                      </div>
                      <select
                        value={st.delayReason || DELAY_REASONS[0]}
                        onChange={(e) =>
                          updateStop(String(st.storeId), {
                            deliveryStatus: 'delayed',
                            delayReason: e.target.value as DelayReasonType,
                          })
                        }
                        className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                      >
                        {DELAY_REASONS.map((reason) => (
                          <option key={reason} value={reason}>
                            {reason}
                          </option>
                        ))}
                      </select>

                      <div className="text-xs text-rose-800">
                        {
                          DELAY_EXPLANATIONS[
                            (st.delayReason ||
                              DELAY_REASONS[0]) as DelayReasonType
                          ]
                        }
                      </div>

                      <input
                        type="text"
                        value={st.delayNote || ''}
                        onChange={(e) =>
                          updateStop(String(st.storeId), {
                            deliveryStatus: 'delayed',
                            delayNote: e.target.value,
                          })
                        }
                        placeholder={
                          st.delayReason === 'Останато'
                            ? 'Задолжително внеси причина...'
                            : 'Дополнителна забелешка (опционално)...'
                        }
                        className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {detailsModal}
      {fullRouteModal}
    </div>
  );
}
