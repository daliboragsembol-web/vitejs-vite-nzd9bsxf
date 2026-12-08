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
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import type {
  AppUser,
  CommercialistDeliveryNote,
  DelayReasonType,
} from '../App';
import { getTodayDateKey } from '../App';

type CommScreen = 'menu' | 'route' | 'create_select' | 'create_edit';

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

interface SavedCommRouteTemplate {
  key: string;
  comm: string;
  day: string;
  city: string;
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

function makeComboKey(comm: string, day: string, city: string): string {
  return `${comm.trim().toLowerCase()}|${day.trim().toLowerCase()}|${city
    .trim()
    .toLowerCase()}`;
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

  // Филтри за "1. Рута"
  const [routeComm, setRouteComm] = useState<string>('');
  const [routeDay, setRouteDay] = useState<string>('');
  const [routeCity, setRouteCity] = useState<string>('');
  const [activeStoreIds, setActiveStoreIds] = useState<string[]>([]);
  const [activePosDrafts, setActivePosDrafts] = useState<
    Record<number, string>
  >({});

  // Статус на посета по дуќан во активна рута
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

  // Уредување на локација и телефон по дуќан
  const [editingLocStoreId, setEditingLocStoreId] = useState<string | null>(
    null
  );
  const [locInputDraft, setLocInputDraft] = useState<string>('');
  const [gpsLoadingStoreId, setGpsLoadingStoreId] = useState<string | null>(
    null
  );

  const [editingPhoneStoreId, setEditingPhoneStoreId] = useState<string | null>(
    null
  );
  const [phoneInputDraft, setPhoneInputDraft] = useState<string>('');

  // Дневни забелешки
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  // Навигација по пакети
  const [navBatchIndex, setNavBatchIndex] = useState<number>(0);
  const [navStarted, setNavStarted] = useState<boolean>(false);

  // Состојби за "2. Креирај рута"
  const [createComm, setCreateComm] = useState<string>('');
  const [createDay, setCreateDay] = useState<string>('');
  const [createCity, setCreateCity] = useState<string>('');
  const [createPoolIds, setCreatePoolIds] = useState<string[]>([]);
  const [createSelectedIds, setCreateSelectedIds] = useState<string[]>([]);
  const [createPosDrafts, setCreatePosDrafts] = useState<
    Record<number, string>
  >({});
  const [createSearchInput, setCreateSearchInput] = useState<string>('');

  // Модал за мапа
  const [fullRouteMapIds, setFullRouteMapIds] = useState<string[] | null>(
    null
  );
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);

  const storeById = useMemo(() => {
    const map = new Map<string, StoreRecord>();
    safeStores.forEach((s) => {
      if (s.id) map.set(String(s.id), s);
    });
    return map;
  }, [safeStores]);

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
    safeStores.forEach((s: any) => {
      const c = String(
        s.commercialist || s.commName || s.salesRep || s.agent || ''
      ).trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [safeStores]);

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
  }, [commercialistsList, commKey, routeComm, createComm]);

  const filterStoresByCriteria = (
    comm: string,
    day: string,
    city: string
  ): StoreRecord[] => {
    if (!comm && !day && !city) return [];
    return safeStores.filter((s: any) => {
      const sComm = String(
        s.commercialist || s.commName || s.salesRep || s.agent || ''
      )
        .trim()
        .toLowerCase();
      const sDay = String(s.day || s.visitDay || s.routeDay || '')
        .trim()
        .toLowerCase();
      const sCity = String(
        s.city || s.municipality || s.region || s.route || ''
      )
        .trim()
        .toLowerCase();

      if (comm && sComm !== comm.trim().toLowerCase()) return false;
      if (day && sDay && sDay !== day.trim().toLowerCase()) return false;
      if (city && !sCity.includes(city.trim().toLowerCase())) return false;
      return true;
    });
  };

  useEffect(() => {
    if (!routeComm && !routeDay && !routeCity) {
      setActiveStoreIds([]);
      return;
    }

    const comboKey = makeComboKey(routeComm, routeDay, routeCity);
    const saved = savedTemplates[comboKey];
    if (saved && saved.storeIds.length > 0) {
      const validSaved = saved.storeIds.filter((id) => storeById.has(id));
      setActiveStoreIds(validSaved);
    } else {
      const matched = filterStoresByCriteria(routeComm, routeDay, routeCity);
      setActiveStoreIds(matched.map((s) => String(s.id)));
    }
    setActivePosDrafts({});
    setNavBatchIndex(0);
    setNavStarted(false);
  }, [routeComm, routeDay, routeCity, savedTemplates, storeById]);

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
        onUpdateStore({
          ...st,
          location: decimalLoc,
        });
        setGpsLoadingStoreId(null);
        setEditingLocStoreId(null);
        setLocInputDraft('');
        onNotify(
          'success',
          `Зачувана GPS локација (${decimalLoc}) во главната база за сите.`
        );
      },
      () => {
        setGpsLoadingStoreId(null);
        onNotify(
          'error',
          'Не може да се преземе GPS локација. Провери дозвола за локација или внеси рачно.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleSaveManualLocation = (st: StoreRecord) => {
    const normalized = normalizeLocationToDecimal(locInputDraft);
    if (!normalized) {
      onNotify('error', 'Внеси координати или Google Maps линк.');
      return;
    }
    onUpdateStore({
      ...st,
      location: normalized,
    });
    setEditingLocStoreId(null);
    setLocInputDraft('');
    onNotify(
      'success',
      `Локацијата (${normalized}) е зачувана во главната база за сите.`
    );
  };

  const handleSavePhone = (st: StoreRecord) => {
    const clean = phoneInputDraft.trim();
    if (!clean) {
      onNotify('error', 'Внеси телефонски број.');
      return;
    }
    onUpdateStore({
      ...st,
      phone: clean,
    });
    setEditingPhoneStoreId(null);
    setPhoneInputDraft('');
    onNotify('success', `Телефонот (${clean}) е зачуван во главната база.`);
  };

  const getNoteValue = (storeId: string): string => {
    if (Object.prototype.hasOwnProperty.call(draftNotes, storeId)) {
      return draftNotes[storeId];
    }
    return todayNotesMap.get(storeId) || '';
  };

  const handleSaveSingleNote = (storeId: string) => {
    const val = getNoteValue(storeId);
    onSaveCommNote(storeId, commKey, val);
    onNotify(
      'success',
      val.trim() ? 'Забелешката е зачувана.' : 'Забелешката е избришана.'
    );
  };

  const handleEnterCreateEditor = () => {
    if (!createComm && !createDay && !createCity) {
      onNotify('error', 'Избери барем еден филтер (комерцијалист, ден или град).');
      return;
    }
    const matched = filterStoresByCriteria(createComm, createDay, createCity);
    const comboKey = makeComboKey(createComm, createDay, createCity);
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

  const createSearchMatches = useMemo(() => {
    const q = createSearchInput.trim().toLowerCase();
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
  }, [safeStores, createSearchInput]);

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
    const comboKey = makeComboKey(createComm, createDay, createCity);
    const nextTemplates = {
      ...savedTemplates,
      [comboKey]: {
        key: comboKey,
        comm: createComm,
        day: createDay,
        city: createCity,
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
    setRouteCity(createCity);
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

        const map = L.map(mapContainerRef.current, { zoomControl: true });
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
        // Игнорирај ако нема пристап до Leaflet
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
              Избор на рута, навигација, GPS локации, телефони и забелешки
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
              Постојана поставеност и редослед на дуќани по ден и град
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
      <div className="space-y-4 text-base">
        {renderHeader('1. Рута', 'menu')}
        {fullRouteModal}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={routeComm}
              onChange={(e) => setRouteComm(e.target.value)}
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
              value={routeDay}
              onChange={(e) => setRouteDay(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white font-medium"
            >
              <option value="">2. Ден</option>
              {daysList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={routeCity}
              onChange={(e) => setRouteCity(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white font-medium"
            >
              <option value="">3. Град</option>
              {citiesList.map((city) => (
                <option key={city} value={city}>
                  {city}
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
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-extrabold inline-flex items-center gap-1.5"
                >
                  <Navigation className="w-4 h-4" />
                  {hasMoreBatches
                    ? 'Продолжи со рутата'
                    : 'Пушти навигација'}
                </button>

                <button
                  type="button"
                  onClick={() => setFullRouteMapIds(activeStoreIds)}
                  className="px-3.5 py-2 rounded-xl bg-sky-50 text-sky-800 border border-sky-200 text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <MapIcon className="w-4 h-4" />
                  Види ја целата рута
                </button>
              </div>
            </div>
          )}
        </div>

        {activeStoreIds.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-base text-slate-500">
            Избери Комерцијалист, Ден и Град за да се вчита активната рута.
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeStoreIds.map((storeId, idx) => {
              const st = storeById.get(storeId);
              if (!st) return null;

              const hasCoords = Boolean(parseLatLng(st) || st.location?.trim());
              const hasPhone = Boolean(st.phone && st.phone.trim());
              const posVal =
                idx in activePosDrafts
                  ? activePosDrafts[idx]
                  : String(idx + 1);
              const noteVal = getNoteValue(st.id);
              const visit = visitStatusMap[st.id] || { status: 'pending' };

              return (
                <div
                  key={`${st.id}-${idx}`}
                  className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 flex items-center gap-2.5">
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
                        className="w-14 rounded-lg border border-blue-300 bg-blue-50/40 px-1.5 py-1 text-center text-base font-extrabold text-blue-800 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-bold text-slate-900 truncate">
                          [{st.code || '—'}] {st.name || 'Дуќан'}
                        </div>
                        {hasPhone && (
                          <a
                            href={cleanPhoneHref(st.phone!)}
                            className="inline-flex items-center gap-1 text-xs text-emerald-700 font-semibold hover:underline"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            {st.phone}
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLocStoreId(
                            editingLocStoreId === st.id ? null : st.id
                          );
                          setLocInputDraft(st.location || '');
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
                      >
                        Смени локација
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
                        className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Навигација
                      </button>
                    </div>
                  </div>

                  {!hasCoords && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 font-semibold">
                      <span>Нема внесена GPS локација за овој дуќан.</span>
                      <button
                        type="button"
                        disabled={gpsLoadingStoreId === st.id}
                        onClick={() => handleCaptureCurrentGps(st)}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold inline-flex items-center gap-1"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        {gpsLoadingStoreId === st.id
                          ? 'Се презема GPS...'
                          : 'Зачувај моментална GPS локација'}
                      </button>
                    </div>
                  )}

                  {!hasPhone && (
                    <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-950 font-semibold">
                      <span>Нема внесен телефон за овој дуќан.</span>
                      {editingPhoneStoreId === st.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="tel"
                            value={phoneInputDraft}
                            onChange={(e) => setPhoneInputDraft(e.target.value)}
                            placeholder="07X XXX XXX"
                            className="rounded-lg border border-sky-300 px-2.5 py-1 bg-white text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => handleSavePhone(st)}
                            className="px-3 py-1 rounded-lg bg-sky-600 text-white font-bold"
                          >
                            Додади
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPhoneStoreId(st.id);
                            setPhoneInputDraft('');
                          }}
                          className="px-3 py-1 rounded-lg bg-sky-600 text-white font-bold"
                        >
                          Додади телефон
                        </button>
                      )}
                    </div>
                  )}

                  {editingLocStoreId === st.id && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={gpsLoadingStoreId === st.id}
                          onClick={() => handleCaptureCurrentGps(st)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-bold inline-flex items-center gap-1.5"
                        >
                          <Crosshair className="w-4 h-4" />
                          {gpsLoadingStoreId === st.id
                            ? 'Се презема GPS...'
                            : 'Земи моментална GPS локација'}
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={locInputDraft}
                          onChange={(e) => setLocInputDraft(e.target.value)}
                          placeholder="42.188976..., 22.300722... или Google Maps линк"
                          className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveManualLocation(st)}
                          className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white font-bold"
                        >
                          Зачувај
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={noteVal}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({
                          ...prev,
                          [st.id]: e.target.value,
                        }))
                      }
                      placeholder="Забелешка..."
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveSingleNote(st.id)}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Зачувај
                    </button>
                  </div>

                  <div className="flex gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setVisitStatusMap((prev) => ({
                          ...prev,
                          [st.id]: { status: 'completed' },
                        }))
                      }
                      className={`flex-1 py-2 rounded-xl font-bold ${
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
                      className={`flex-1 py-2 rounded-xl font-bold ${
                        visit.status === 'delayed'
                          ? 'bg-amber-600 text-white'
                          : 'bg-amber-50 text-amber-900 border border-amber-200'
                      }`}
                    >
                      Одложено
                    </button>
                  </div>

                  {visit.status === 'delayed' && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs">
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
    const previewMatched = filterStoresByCriteria(
      createComm,
      createDay,
      createCity
    );

    return (
      <div className="space-y-4 text-base">
        {renderHeader('2. Креирај рута — Избор од база', 'menu')}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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

            <select
              value={createCity}
              onChange={(e) => setCreateCity(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-base bg-white font-medium"
            >
              <option value="">3. Град</option>
              {citiesList.map((city) => (
                <option key={city} value={city}>
                  {city}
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
2. src/App.tsx (целосен фајл со поврзан onUpdateStore)
TypeScript
import React, { useState, useEffect, useCallback } from 'react';
import StoresPanel from './components/StoresPanel';
import DriverWorkspace from './components/DriverWorkspace';
import CommercialistWorkspace from './components/CommercialistWorkspace';
import WarehouseWorkspace from './components/WarehouseWorkspace';
import type { StoreRecord, NewStoreInput } from './types/store';

const STORAGE_KEY = 'ag_sembol_stores_v1';
const USERS_STORAGE_KEY = 'ag_sembol_users_v1';
const ROUTES_STORAGE_KEY = 'ag_sembol_driver_routes_v1';
const COMM_NOTES_STORAGE_KEY = 'ag_sembol_comm_notes_v1';

const CLOUD_BIN_URL = 'https://api.jsonbin.io/v3/b/6b15ee8575de94618d47ee94';
const CLOUD_API_KEY =
  '$2a$10$jlIK9yZdawY4WDSQfrCNuObjTS1KFq5zmNz.sZnVCjL.ZZLs97v2i';

export type UserRole = 'driver' | 'commercialist' | 'warehouse';

export type AppUser = {
  id: string;
  username: string;
  password: string;
  role: UserRole;
  name?: string;
};

export type DelayReasonType =
  | 'Не ја сака робата'
  | 'Нема пари'
  | 'Затворен дуќан'
  | 'Погрешна локација'
  | 'Останато';

export type UnloadedReasonType =
  | 'Нема место'
  | 'Не е во рута за носење'
  | 'Шоферот не ја зел'
  | 'Опис';

export type DriverRouteStop = {
  storeId: string;
  deliveryStatus?: 'pending' | 'completed' | 'delayed';
  delayReason?: DelayReasonType;
  delayNote?: string;
  warehouseStatus?: 'pending' | 'loaded' | 'unloaded';
  unloadedReason?: UnloadedReasonType;
  unloadedNote?: string;
};

export type DriverRoutePlan = {
  id: string;
  driverUsername: string;
  createdAt: number;
  updatedAt: number;
  isActive: boolean;
  fullRouteLoaded?: boolean;
  stops: DriverRouteStop[];
};

export type CommercialistDeliveryNote = {
  id: string;
  storeId: string;
  commercialistUsername: string;
  dateKey: string;
  noteText: string;
  createdAt: number;
};

type RemotePayload = {
  stores: StoreRecord[];
  users: AppUser[];
  driverRoutes?: DriverRoutePlan[];
  commNotes?: CommercialistDeliveryNote[];
  updatedAt?: number;
};

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'driver') return 'Шофер';
  if (role === 'warehouse') return 'Магацин';
  return 'Комерцијалист';
}

function loadLocalStores(): StoreRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalUsers(): AppUser[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalRoutes(): DriverRoutePlan[] {
  try {
    const raw = localStorage.getItem(ROUTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalCommNotes(): CommercialistDeliveryNote[] {
  try {
    const raw = localStorage.getItem(COMM_NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function fetchFromCloud(): Promise<RemotePayload | null> {
  if (!CLOUD_BIN_URL) return null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (CLOUD_API_KEY) {
    headers['X-Access-Key'] = CLOUD_API_KEY;
  }

  const res = await fetch(CLOUD_BIN_URL, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const json = await res.json();
  const record = json?.record ?? json;

  return {
    stores: Array.isArray(record?.stores) ? record.stores : [],
    users: Array.isArray(record?.users) ? record.users : [],
    driverRoutes: Array.isArray(record?.driverRoutes)
      ? record.driverRoutes
      : [],
    commNotes: Array.isArray(record?.commNotes) ? record.commNotes : [],
    updatedAt: typeof record?.updatedAt === 'number' ? record.updatedAt : 0,
  };
}

async function saveToCloud(payload: RemotePayload): Promise<void> {
  if (!CLOUD_BIN_URL) return;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (CLOUD_API_KEY) {
    headers['X-Access-Key'] = CLOUD_API_KEY;
  }

  const res = await fetch(CLOUD_BIN_URL, {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
}

export default function App() {
  const [stores, setStores] = useState<StoreRecord[]>(loadLocalStores);
  const [users, setUsers] = useState<AppUser[]>(loadLocalUsers);
  const [driverRoutes, setDriverRoutes] =
    useState<DriverRoutePlan[]>(loadLocalRoutes);
  const [commNotes, setCommNotes] =
    useState<CommercialistDeliveryNote[]>(loadLocalCommNotes);

  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [activeUser, setActiveUser] = useState<AppUser | null>(null);

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const persistLocal = useCallback(
    (
      nextStores: StoreRecord[],
      nextUsers: AppUser[],
      nextRoutes: DriverRoutePlan[],
      nextCommNotes: CommercialistDeliveryNote[]
    ) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextStores));
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(nextUsers));
        localStorage.setItem(ROUTES_STORAGE_KEY, JSON.stringify(nextRoutes));
        localStorage.setItem(
          COMM_NOTES_STORAGE_KEY,
          JSON.stringify(nextCommNotes)
        );
      } catch {
        // игнорирај ако локалната меморија е полна
      }
    },
    []
  );

  const pushState = useCallback(
    async (
      nextStores: StoreRecord[],
      nextUsers: AppUser[],
      nextRoutes: DriverRoutePlan[],
      nextCommNotes: CommercialistDeliveryNote[]
    ) => {
      persistLocal(nextStores, nextUsers, nextRoutes, nextCommNotes);
      if (!CLOUD_BIN_URL) return;

      try {
        setIsSyncing(true);
        await saveToCloud({
          stores: nextStores,
          users: nextUsers,
          driverRoutes: nextRoutes,
          commNotes: nextCommNotes,
          updatedAt: Date.now(),
        });
      } catch {
        notify(
          'error',
          'Зачувано локално, но синхронизацијата кон облак-линкот не успеа.'
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [persistLocal, notify]
  );

  const pullLatestFromCloud = useCallback(
    async (showMessage = false) => {
      if (!CLOUD_BIN_URL) {
        if (showMessage) {
          notify(
            'error',
            'Внеси CLOUD_BIN_URL во App.tsx за влечење преку линк.'
          );
        }
        return;
      }

      try {
        setIsSyncing(true);
        const remote = await fetchFromCloud();
        if (!remote) return;
        const nextRoutes = remote.driverRoutes ?? [];
        const nextCommNotes = remote.commNotes ?? [];
        setStores(remote.stores);
        setUsers(remote.users);
        setDriverRoutes(nextRoutes);
        setCommNotes(nextCommNotes);
        persistLocal(remote.stores, remote.users, nextRoutes, nextCommNotes);
        if (showMessage) {
          notify(
            'success',
            `Повлечени се ${remote.stores.length} дуќани од облак-линкот.`
          );
        }
      } catch {
        if (showMessage) {
          notify('error', 'Не може да се повлечат податоци од облак-линкот.');
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [persistLocal, notify]
  );

  useEffect(() => {
    pullLatestFromCloud(false);
  }, [pullLatestFromCloud]);

  const handleImportStores = (items: NewStoreInput[]) => {
    const now = Date.now();
    const records: StoreRecord[] = items.map((item, idx) => ({
      id: `${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      ...item,
    }));
    const nextStores = [...records, ...stores];
    setStores(nextStores);
    void pushState(nextStores, users, driverRoutes, commNotes);
  };

  const handleUpdateStore = (updated: StoreRecord) => {
    const nextStores = stores.map((s) => (s.id === updated.id ? updated : s));
    setStores(nextStores);
    void pushState(nextStores, users, driverRoutes, commNotes);
  };

  const handleDeleteStore = (storeId: string) => {
    const nextStores = stores.filter((s) => s.id !== storeId);
    setStores(nextStores);
    void pushState(nextStores, users, driverRoutes, commNotes);
  };

  const handleDeleteManyStores = (storeIds: string[]) => {
    const idSet = new Set(storeIds);
    const nextStores = stores.filter((s) => !idSet.has(s.id));
    setStores(nextStores);
    void pushState(nextStores, users, driverRoutes, commNotes);
  };

  const handleAddUser = (user: Omit<AppUser, 'id'>) => {
    const newUser: AppUser = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ...user,
    };
    const nextUsers = [newUser, ...users];
    setUsers(nextUsers);
    void pushState(stores, nextUsers, driverRoutes, commNotes);
  };

  const handleDeleteUser = (userId: string) => {
    const nextUsers = users.filter((u) => u.id !== userId);
    setUsers(nextUsers);
    void pushState(stores, nextUsers, driverRoutes, commNotes);
  };

  const handleSaveDriverRoute = (plan: DriverRoutePlan) => {
    const exists = driverRoutes.some((r) => r.id === plan.id);
    const nextRoutes = exists
      ? driverRoutes.map((r) => (r.id === plan.id ? plan : r))
      : [plan, ...driverRoutes];
    setDriverRoutes(nextRoutes);
    void pushState(stores, users, nextRoutes, commNotes);
  };

  const handleSaveCommNote = (
    storeId: string,
    commercialistUsername: string,
    noteText: string
  ) => {
    const today = getTodayDateKey();
    const trimmed = noteText.trim();
    const filtered = commNotes.filter(
      (n) => !(n.storeId === storeId && n.dateKey === today)
    );
    const nextNotes = trimmed
      ? [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            storeId,
            commercialistUsername,
            dateKey: today,
            noteText: trimmed,
            createdAt: Date.now(),
          },
          ...filtered,
        ]
      : filtered;
    setCommNotes(nextNotes);
    void pushState(stores, users, driverRoutes, nextNotes);
  };

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    const cleanUser = loginUsername.trim();
    const cleanPass = loginPassword.trim();

    if (!cleanUser || !cleanPass) {
      setLoginError('Внесете корисничко име и лозинка.');
      return;
    }

    if (cleanUser.toLowerCase() === 'admin' && cleanPass === '0000') {
      setIsAdminLoggedIn(true);
      setActiveUser(null);
      setLoginUsername('');
      setLoginPassword('');
      return;
    }

    const matchedUser = users.find((u) => {
      const targetUser = (u.username || u.name || '').trim().toLowerCase();
      const targetPass = (u.password || '').trim();
      return (
        targetUser === cleanUser.toLowerCase() &&
        targetPass !== '' &&
        targetPass === cleanPass
      );
    });

    if (matchedUser) {
      setActiveUser(matchedUser);
      setIsAdminLoggedIn(false);
      setLoginUsername('');
      setLoginPassword('');
      return;
    }

    setLoginError('Погрешно корисничко име или лозинка.');
  };

  const handleLogoutAll = () => {
    setIsAdminLoggedIn(false);
    setActiveUser(null);
    setLoginUsername('');
    setLoginPassword('');
    setLoginError('');
  };

  const renderToast = () =>
    toast ? (
      <div
        className={`rounded-xl px-4 py-3 text-sm font-medium border ${
          toast.type === 'success'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}
      >
        {toast.text}
      </div>
    ) : null;

  if (!isAdminLoggedIn && activeUser && activeUser.role === 'driver') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        <div className="max-w-5xl mx-auto space-y-4">
          {renderToast()}
          <DriverWorkspace
            user={activeUser}
            stores={stores}
            driverRoutes={driverRoutes}
            commNotes={commNotes}
            isSyncing={isSyncing}
            onSaveRoute={handleSaveDriverRoute}
            onRefresh={() => void pullLatestFromCloud(true)}
            onLogout={handleLogoutAll}
            onNotify={notify}
          />
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn && activeUser && activeUser.role === 'commercialist') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        <div className="max-w-5xl mx-auto space-y-4">
          {renderToast()}
          <CommercialistWorkspace
            user={activeUser}
            stores={stores}
            commNotes={commNotes}
            isSyncing={isSyncing}
            onSaveCommNote={handleSaveCommNote}
            onUpdateStore={handleUpdateStore}
            onRefresh={() => void pullLatestFromCloud(true)}
            onLogout={handleLogoutAll}
            onNotify={notify}
          />
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn && activeUser && activeUser.role === 'warehouse') {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 p-3 md:p-6">
        <div className="max-w-5xl mx-auto space-y-4">
          {renderToast()}
          <WarehouseWorkspace
            user={activeUser}
            stores={stores}
            driverRoutes={driverRoutes}
            isSyncing={isSyncing}
            onUpdateRoute={handleSaveDriverRoute}
            onRefresh={() => void pullLatestFromCloud(true)}
            onLogout={handleLogoutAll}
            onNotify={notify}
          />
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 max-w-md w-full space-y-5">
          <div className="text-center space-y-1">
            <h1 className="text-xl font-bold text-slate-900">
              Аг Сембол — Дистрибуција и Рути
            </h1>
            <p className="text-sm text-slate-600">
              Внесете корисничко име и лозинка за најава.
            </p>
          </div>

          <form
            onSubmit={handleLoginSubmit}
            className="space-y-4 border-t border-slate-100 pt-4"
          >
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Корисничко име
              </label>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="Внесете корисничко име..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Лозинка
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Внесете лозинка..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {loginError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              className="w-full px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors"
            >
              Најави се
            </button>
          </form>

          <div className="border-t border-slate-100 pt-3 flex items-center justify-between text-xs text-slate-500">
            <span>Синхронизација со база:</span>
            <button
              type="button"
              onClick={() => void pullLatestFromCloud(true)}
              disabled={isSyncing}
              className="font-semibold text-emerald-700 hover:underline disabled:opacity-60"
            >
              {isSyncing ? 'Се освежува...' : 'Освежи корисници'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-4">
        <header className="bg-white rounded-2xl shadow-sm border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg md:text-xl font-bold text-slate-900">
              Аг Сембол — Дистрибуција и Рути
            </h1>
            <p className="text-xs text-slate-500">
              Административен панел за дуќани, корисници и рути за возачи
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void pullLatestFromCloud(true)}
              disabled={isSyncing}
              className="px-3 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold disabled:opacity-60"
            >
              {isSyncing ? 'Синхронизира...' : 'Освежи од линк'}
            </button>
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-blue-50 text-blue-700">
              Вкупно дуќани: {stores.length}
            </span>
          </div>
        </header>

        {renderToast()}

        <StoresPanel
          stores={stores}
          users={users}
          onImportStores={handleImportStores}
          onUpdateStore={handleUpdateStore}
          onDeleteStore={handleDeleteStore}
          onDeleteManyStores={handleDeleteManyStores}
          onAddUser={handleAddUser}
          onDeleteUser={handleDeleteUser}
          onLogout={handleLogoutAll}
          onNotify={notify}
        />
      </div>
    </div>
  );
}
