import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Camera,
  Plus,
  Trash2,
  LogOut,
  RefreshCw,
  Navigation,
  MapPin,
  Map as MapIcon,
  X,
  Delete,
  Check,
  Search,
  Building2,
  PackageX,
  RotateCcw,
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

type DriverScreen = 'menu' | 'create' | 'active' | 'load';
type CreateOptionMode = 'none' | 'code' | 'name' | 'camera' | 'route';
type UndeliveredReasonOption = DelayReasonType | 'Не стигнав / немав време';

type UnloadedReasonOption =
  | 'Нема место во комбето'
  | 'Не е по рута за носење'
  | 'Не е спремен во магацин'
  | 'Ќе се носи друг ден'
  | 'Ќе го носи друг шофер'
  | 'Останато';

interface TodayUnloadedItem {
  storeId: string;
  reason: UnloadedReasonOption;
  note: string;
  removedAt: number;
}

const DELAY_REASONS: UndeliveredReasonOption[] = [
  'Не ја сака робата',
  'Нема пари',
  'Затворен дуќан',
  'Погрешна локација',
  'Не стигнав / немав време',
  'Останато',
];

const DELAY_EXPLANATIONS: Record<UndeliveredReasonOption, string> = {
  'Не ја сака робата': 'Купувачот одбива прием на дел или цела нарачка.',
  'Нема пари': 'Нема готовина / средства за плаќање при испорака.',
  'Затворен дуќан': 'Објектот е затворен во моментот на посета.',
  'Погрешна локација': 'Адресата или координатите не се совпаѓаат со терен.',
  'Не стигнав / немав време':
    'Не беше можно да се стигне навреме поради време/рута.',
  'Останато': 'Друга причина (задолжително наведи кратко објаснување).',
};

const UNLOADED_REASONS: UnloadedReasonOption[] = [
  'Нема место во комбето',
  'Не е по рута за носење',
  'Не е спремен во магацин',
  'Ќе се носи друг ден',
  'Ќе го носи друг шофер',
  'Останато',
];

const WEEKDAYS = [
  'Понеделник',
  'Вторник',
  'Среда',
  'Четврток',
  'Петок',
  'Сабота',
  'Недела',
];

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

function getTodayUnloadedStorageKey(driverKey: string): string {
  return `ag_sembol_today_unloaded_${driverKey.toLowerCase()}_${getTodayDateKey()}`;
}

function readTodayUnloadedList(driverKey: string): TodayUnloadedItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getTodayUnloadedStorageKey(driverKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x) => x && typeof x.storeId === 'string');
  } catch {
    return [];
  }
}

function persistTodayUnloadedList(
  driverKey: string,
  items: TodayUnloadedItem[]
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      getTodayUnloadedStorageKey(driverKey),
      JSON.stringify(items)
    );
  } catch {
    // игнорирај
  }
}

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

function ensureTesseractLoaded(): Promise<any> {
  return new Promise((resolve, reject) => {
    const w = window as any;
    if (w.Tesseract && typeof w.Tesseract.recognize === 'function') {
      resolve(w.Tesseract);
      return;
    }

    const existing = document.getElementById(
      'tesseract-js-cdn'
    ) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () =>
        resolve((window as any).Tesseract)
      );
      existing.addEventListener('error', () =>
        reject(new Error('Tesseract OCR не можеше да се вчита'))
      );
      return;
    }

    const script = document.createElement('script');
    script.id = 'tesseract-js-cdn';
    script.src =
      'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    script.async = true;
    script.onload = () => resolve((window as any).Tesseract);
    script.onerror = () =>
      reject(new Error('Tesseract OCR не можеше да се вчита'));
    document.body.appendChild(script);
  });
}

async function preprocessImageForSixDigitOcr(
  file: File
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxWidth = 1800;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(url);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
          const gray =
            0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          const boosted = gray < 145 ? 0 : 255;
          data[i] = boosted;
          data[i + 1] = boosted;
          data[i + 2] = boosted;
        }
        ctx.putImageData(imageData, 0, 0);
        const processed = canvas.toDataURL('image/png');
        URL.revokeObjectURL(url);
        resolve(processed);
      } catch {
        URL.revokeObjectURL(url);
        resolve(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve('');
    };
    img.src = url;
  });
}

function extractSixDigitCodes(rawText: string): string[] {
  if (!rawText) return [];
  const matches = rawText.match(/\b\d{6}\b/g) || [];
  const seen = new Set<string>();
  const result: string[] = [];
  matches.forEach((m) => {
    const clean = m.trim();
    if (/^\d{6}$/.test(clean) && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  });
  return result;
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
  const [createMode, setCreateMode] = useState<CreateOptionMode>('none');

  const [draftStoreIds, setDraftStoreIds] = useState<string[]>([]);
  const [positionDrafts, setPositionDrafts] = useState<Record<number, string>>(
    {}
  );

  // Опција 1: Шифра со компактна нумеричка тастатура
  const [codeKeypadValue, setCodeKeypadValue] = useState('');

  // Опција 2: Пребарување по име
  const [nameQuery, setNameQuery] = useState('');

  // Модал за повеќе подружници на иста шифра
  const [branchPrompt, setBranchPrompt] = useState<{
    queryLabel: string;
    candidates: StoreRecord[];
  } | null>(null);

  // Опција 4: Избор на рута (Комерцијалист и Ден)
  const [selectedComm, setSelectedComm] = useState('');
  const [selectedDay, setSelectedDay] = useState('');
  const [addedBatches, setAddedBatches] = useState<string[]>([]);

  // Опција 3: Слика / камера за 6-цифрени шифри
  const [photoPreview, setPhotoPreview] = useState('');
  const [isScanningPhoto, setIsScanningPhoto] = useState(false);
  const [scanProgressText, setScanProgressText] = useState('');
  const [detectedSixCodes, setDetectedSixCodes] = useState<string[]>([]);
  const [selectedScannedCodes, setSelectedScannedCodes] = useState<string[]>(
    []
  );
  const [photoCodes, setPhotoCodes] = useState('');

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

  // Модал за „Не однесена роба“ кај конкретен стоп во активна рута
  const [undeliveredModal, setUndeliveredModal] = useState<{
    storeId: string;
    reason: UndeliveredReasonOption;
    note: string;
  } | null>(null);

  // Прашање при „Заврши“ (рута): Дали останатите од рутата се однесени?
  const [confirmWholeRouteModal, setConfirmWholeRouteModal] =
    useState<boolean>(false);

  // Режим кога шоферот одбрал „Не“ при завршување рута
  const [partialDeliveryMode, setPartialDeliveryMode] =
    useState<boolean>(false);

  // Модал за „Не е утоварено“ кај конкретен стоп во утовар
  const [unloadedModal, setUnloadedModal] = useState<{
    storeId: string;
    reason: UnloadedReasonOption;
    note: string;
  } | null>(null);

  // Прашање при „Заврши утовар“: Дали останатите дуќани се утоварени?
  const [confirmLoadModal, setConfirmLoadModal] = useState<boolean>(false);

  // Неутоварени од денес (може да се уредуваат или вратат во утовар/рута)
  const [todayUnloaded, setTodayUnloaded] = useState<TodayUnloadedItem[]>(() =>
    readTodayUnloadedList(driverKey)
  );
  const [todayUnloadedModalOpen, setTodayUnloadedModalOpen] =
    useState<boolean>(false);
  const [editingTodayUnloadedId, setEditingTodayUnloadedId] = useState<
    string | null
  >(null);

  useEffect(() => {
    setTodayUnloaded(readTodayUnloadedList(driverKey));
  }, [driverKey]);

  const updateTodayUnloaded = (
    updater: (prev: TodayUnloadedItem[]) => TodayUnloadedItem[]
  ) => {
    setTodayUnloaded((prev) => {
      const next = updater(prev);
      persistTodayUnloadedList(driverKey, next);
      return next;
    });
  };

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersLayerRef = useRef<any>(null);
  const lastFetchedIdsRef = useRef<string>('');
  const lastRouteIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const currentRouteId = activeRoute?.id;
    if (lastRouteIdRef.current !== currentRouteId) {
      lastRouteIdRef.current = currentRouteId;
      setNavBatchIndex(0);
      setNavStarted(false);
      setPartialDeliveryMode(false);
    }
  }, [activeRoute?.id]);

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
  }, [screen, activeRoute?.id, onRecordActivity, storeById, driverKey]);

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

  const filteredStores = useMemo(() => {
    const hasFilter = Boolean(selectedComm || selectedDay);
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

      if (selectedComm && comm !== selectedComm.trim().toLowerCase()) {
        return false;
      }
      if (selectedDay && day !== selectedDay.trim().toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [safeStores, selectedComm, selectedDay]);

  const openCreate = () => {
    setCreateMode('none');
    setDraftStoreIds([]);
    setPositionDrafts({});
    setAddedBatches([]);
    setCodeKeypadValue('');
    setNameQuery('');
    setBranchPrompt(null);
    setPhotoPreview('');
    setDetectedSixCodes([]);
    setSelectedScannedCodes([]);
    setPhotoCodes('');
    setScreen('create');
  };

  const openEditActive = () => {
    if (!activeRoute) {
      openCreate();
      return;
    }
    setCreateMode('none');
    setDraftStoreIds(
      (activeRoute.stops || []).map((st) => String(st.storeId || ''))
    );
    setPositionDrafts({});
    setAddedBatches([]);
    setCodeKeypadValue('');
    setNameQuery('');
    setBranchPrompt(null);
    setPhotoPreview('');
    setDetectedSixCodes([]);
    setSelectedScannedCodes([]);
    setPhotoCodes('');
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

  const selectStoreWithBranchCheck = (
    targetStore: StoreRecord,
    queryLabel: string
  ) => {
    const info = searchStoresWithBranches(
      safeStores,
      String(targetStore.code || targetStore.name || ''),
      30
    );
    const sameCodeList = safeStores.filter((s) => {
      const a = String(s.code || '')
        .trim()
        .toLowerCase();
      const b = String(targetStore.code || '')
        .trim()
        .toLowerCase();
      return Boolean(
        a && b && (a === b || a.replace(/^0+/, '') === b.replace(/^0+/, ''))
      );
    });

    if (sameCodeList.length > 1) {
      setBranchPrompt({
        queryLabel: `${queryLabel} (${sameCodeList.length} подружници)`,
        candidates: sameCodeList,
      });
      return;
    }

    if (
      info.hasMultipleBranches &&
      info.matches.length > 1 &&
      !targetStore.code
    ) {
      setBranchPrompt({
        queryLabel,
        candidates: info.matches,
      });
      return;
    }

    addStoreId(String(targetStore.id));
    onNotify('success', `Додаден: ${targetStore.name || targetStore.code}`);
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
      onNotify('error', 'Нема дуќани за избраниот ден.');
      return;
    }
    const label = [
      selectedComm || 'Сите комерцијалисти',
      selectedDay || 'Сите денови',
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
      `Додадена група „${label}“ (${filteredStores.length} дуќани).`
    );
  };

  const selectOnlyWithOrder = () => {
    const withOrder = filteredStores.filter((s) => hasStoreOrder(s, s.id));
    if (!withOrder.length) {
      onNotify(
        'error',
        'Во тековната група не се означени дуќани со нарачка.'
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

  // Резултати за Опција 1 (шифра)
  const codeMatches = useMemo(() => {
    const q = codeKeypadValue.trim().toLowerCase();
    if (!q) return [];
    const qNoZero = q.replace(/^0+/, '');
    return safeStores
      .filter((s: any) => {
        const code = String(s.code || '')
          .trim()
          .toLowerCase();
        const codeNoZero = code.replace(/^0+/, '');
        return (
          code.includes(q) || (qNoZero && codeNoZero.includes(qNoZero))
        );
      })
      .slice(0, 30);
  }, [safeStores, codeKeypadValue]);

  const handleKeypadDigit = (digit: string) => {
    setCodeKeypadValue((prev) => `${prev}${digit}`.slice(0, 12));
  };

  const handleKeypadBackspace = () => {
    setCodeKeypadValue((prev) => prev.slice(0, -1));
  };

  const handleKeypadClear = () => {
    setCodeKeypadValue('');
  };

  const handleConfirmKeypadCode = () => {
    const q = codeKeypadValue.trim().toLowerCase();
    if (!q) return;
    const qNoZero = q.replace(/^0+/, '');
    const exactMatches = safeStores.filter((s: any) => {
      const code = String(s.code || '')
        .trim()
        .toLowerCase();
      const codeNoZero = code.replace(/^0+/, '');
      return code === q || (qNoZero && codeNoZero === qNoZero);
    });

    if (exactMatches.length === 1) {
      addStoreId(String(exactMatches[0].id));
      setCodeKeypadValue('');
      onNotify(
        'success',
        `Додаден: ${exactMatches[0].name || exactMatches[0].code}`
      );
      return;
    }

    if (exactMatches.length > 1) {
      setBranchPrompt({
        queryLabel: `Шифра ${codeKeypadValue}`,
        candidates: exactMatches,
      });
      return;
    }

    if (codeMatches.length === 1) {
      selectStoreWithBranchCheck(codeMatches[0], `Шифра ${codeKeypadValue}`);
      setCodeKeypadValue('');
      return;
    }

    if (codeMatches.length > 1) {
      onNotify(
        'success',
        `Најдени ${codeMatches.length} дуќани — одбери го вистинскиот од листата.`
      );
      return;
    }

    onNotify('error', `Не е најден дуќан со шифра: ${codeKeypadValue}`);
  };

  // Резултати за Опција 2 (име / букви)
  const nameMatches = useMemo(() => {
    const q = nameQuery.trim().toLowerCase();
    if (!q) return [];
    return safeStores
      .filter((s: any) => {
        const name = String(s.name || '').toLowerCase();
        const address = String(s.address || '').toLowerCase();
        const city = String(s.city || s.route || '').toLowerCase();
        return name.includes(q) || address.includes(q) || city.includes(q);
      })
      .slice(0, 40);
  }, [safeStores, nameQuery]);

  // Опција 3: Слика / камера со OCR за 6-цифрени шифри
  const runSixDigitOcr = async (file: File) => {
    setIsScanningPhoto(true);
    setScanProgressText('Се подготвува сликата...');
    setDetectedSixCodes([]);
    setSelectedScannedCodes([]);

    try {
      const processedDataUrl = await preprocessImageForSixDigitOcr(file);
      const Tesseract = await ensureTesseractLoaded();
      setScanProgressText('Се скенира сликата...');

      const result = await Tesseract.recognize(
        processedDataUrl || file,
        'eng',
        {
          tessedit_char_whitelist: '0123456789\n ',
          logger: (m: any) => {
            if (
              m?.status === 'recognizing text' &&
              typeof m.progress === 'number'
            ) {
              const pct = Math.round(m.progress * 100);
              setScanProgressText(`${pct}%...`);
            }
          },
        }
      );

      const text = String(result?.data?.text || '');
      const codes = extractSixDigitCodes(text);
      setDetectedSixCodes(codes);
      setSelectedScannedCodes(codes);

      if (codes.length > 0) {
        onNotify(
          'success',
          `Пронајдени ${codes.length} шест-цифрени шифри: ${codes.join(', ')}`
        );
      } else {
        onNotify(
          'error',
          'Не се пронајдоа 6-цифрени шифри на сликата.'
        );
      }
    } catch {
      onNotify(
        'error',
        'Проблем при OCR читање — внеси ги 6-цифрените шифри рачно.'
      );
    } finally {
      setIsScanningPhoto(false);
      setScanProgressText('');
    }
  };

  const handlePhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoPreview(URL.createObjectURL(file));
    void runSixDigitOcr(file);
  };

  const toggleScannedCode = (code: string) => {
    setSelectedScannedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const addStoresByCodeList = (rawCodes: string[]) => {
    const cleanedCodes = Array.from(
      new Set(rawCodes.map((c) => c.trim().toLowerCase()).filter(Boolean))
    );
    if (!cleanedCodes.length) {
      onNotify('error', 'Нема шифри за додавање.');
      return;
    }

    let addedCount = 0;
    const unmatchedCodes: string[] = [];
    const multiBranchGroups: { code: string; matches: StoreRecord[] }[] = [];

    cleanedCodes.forEach((code) => {
      const codeNoZero = code.replace(/^0+/, '');
      const matches = safeStores.filter((s: any) => {
        const sCode = String(s.code || '')
          .trim()
          .toLowerCase();
        const sCodeNoZero = sCode.replace(/^0+/, '');
        return (
          sCode === code || (codeNoZero && sCodeNoZero === codeNoZero)
        );
      });

      if (matches.length === 0) {
        unmatchedCodes.push(code);
      } else if (matches.length === 1) {
        if (!draftStoreIds.includes(String(matches[0].id))) {
          addStoreId(String(matches[0].id));
          addedCount += 1;
        }
      } else {
        multiBranchGroups.push({ code, matches });
      }
    });

    if (multiBranchGroups.length > 0) {
      setBranchPrompt({
        queryLabel: `Шифра ${multiBranchGroups[0].code}`,
        candidates: multiBranchGroups[0].matches,
      });
    }

    if (addedCount > 0) {
      onNotify(
        'success',
        `Додадени ${addedCount} дуќани во рутата.${
          unmatchedCodes.length
            ? ` Ненајдени шифри: ${unmatchedCodes.join(', ')}`
            : ''
        }`
      );
    } else if (multiBranchGroups.length === 0) {
      onNotify(
        'error',
        `Нема совпаѓање во базата за: ${
          unmatchedCodes.join(', ') || 'внесените шифри'
        }`
      );
    }
  };

  const handleAddSelectedScannedCodes = () => {
    addStoresByCodeList(selectedScannedCodes);
  };

  const handleAddManualPhotoCodes = () => {
    const parts = photoCodes
      .split(/[\s,;|\n]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (!parts.length) return;
    addStoresByCodeList(parts);
    setPhotoCodes('');
  };

  const suggestDrivingOrder = () => {
    if (draftStoreIds.length < 2) return;
    const optimized = buildSuggestedOrder(draftStoreIds, storeById);
    setDraftStoreIds(optimized);
    setPositionDrafts({});
    onNotify('success', 'Оптимизиран е редоследот за возење.');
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
    }
  };

  const applyStopPositionChange = (fromIdx: number, rawValue: string) => {
    const clean = rawValue.replace(/[^\d]/g, '');
    setPositionDrafts((prev) => ({ ...prev, [fromIdx]: clean }));

    if (!clean) return;
    const parsed = Number.parseInt(clean, 10);
    if (Number.isNaN(parsed) || parsed < 1) return;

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
  };

  const handlePositionFocus = (idx: number) => {
    setPositionDrafts((prev) => ({ ...prev, [idx]: '' }));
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

  const handleSaveRoute = () => {
    if (!draftStoreIds.length) {
      onNotify('error', 'Додади барем еден дуќан.');
      return;
    }

    const oldMap = new Map<string, DriverRouteStop>();
    if (activeRoute) {
      (activeRoute.stops || []).forEach((st) =>
        oldMap.set(String(st.storeId), st)
      );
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
    try {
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
      setPartialDeliveryMode(false);
      onNotify('success', 'Рутата е зачувана.');
      setScreen('active');
    } catch {
      onNotify('error', 'Настана грешка при зачувување на рутата.');
    }
  };

  const handleDeleteRouteOnly = () => {
    if (!activeRoute) return;
    if (!window.confirm('Дали сакаш да ја избришеш активната рута?')) {
      return;
    }

    try {
      onSaveRoute({
        ...activeRoute,
        updatedAt: Date.now(),
        isActive: false,
        stops: [],
      });
      setDraftStoreIds([]);
      setNavBatchIndex(0);
      setNavStarted(false);
      setPartialDeliveryMode(false);
      setConfirmWholeRouteModal(false);
      onNotify('success', 'Рутата е избришана.');
      setScreen('menu');
    } catch {
      onNotify('error', 'Настана грешка при бришење на рутата.');
    }
  };

  const finalizeRouteWithReport = (
    routePlan: DriverRoutePlan,
    stopsSnapshot: DriverRouteStop[]
  ) => {
    const totalCount = stopsSnapshot.length;
    const undeliveredStops = stopsSnapshot.filter(
      (s) => s.deliveryStatus === 'delayed'
    );
    const deliveredCount = Math.max(0, totalCount - undeliveredStops.length);
    const successPct =
      totalCount > 0
        ? Number(((deliveredCount / totalCount) * 100).toFixed(1))
        : 100;

    const undeliveredSummary = undeliveredStops
      .map((s) => {
        const st: any = storeById.get(String(s.storeId));
        const label = `[${st?.code || '—'}] ${st?.name || 'Дуќан'}`;
        const reason = s.delayReason
          ? s.delayReason === 'Останато' && s.delayNote
            ? `${s.delayReason}: ${s.delayNote}`
            : s.delayNote
            ? `${s.delayReason} (${s.delayNote})`
            : s.delayReason
          : 'Не однесена роба';
        return `${label} (${reason})`;
      })
      .join(' | ');

    try {
      onSaveRoute({
        ...routePlan,
        updatedAt: Date.now(),
        isActive: false,
        stops: stopsSnapshot,
      });

      if (onRecordActivity) {
        onRecordActivity({
          id: `driver-route-report-${routePlan.id}-${Date.now()}`,
          dateKey: getTodayDateKey(),
          username: driverKey,
          role: 'driver',
          status: `Завршена рута: ${deliveredCount} однесени од ${totalCount} (${successPct}%)`,
          buttonOutcome:
            undeliveredStops.length === 0
              ? 'completed_order'
              : 'passed_no_order',
          reasonLabel:
            undeliveredStops.length > 0
              ? `Неоднесени (${undeliveredStops.length}): ${undeliveredSummary}`
              : 'Цела рута однесена (100%)',
          privateAdminNote: `Шофер: ${driverKey} | Однесени: ${deliveredCount}/${totalCount} (${successPct}%)`,
        });
      }

      setDraftStoreIds([]);
      setNavBatchIndex(0);
      setNavStarted(false);
      setPartialDeliveryMode(false);
      setConfirmWholeRouteModal(false);
      onNotify(
        'success',
        `Рутата е затворена (${deliveredCount} од ${totalCount}, ${successPct}%).`
      );
      setScreen('menu');
    } catch {
      onNotify('error', 'Настана грешка при затворање на рутата.');
    }
  };

  const handleWholeRouteYes = () => {
    if (!activeRoute) return;
    const updatedStops: DriverRouteStop[] = (activeRoute.stops || []).map(
      (st) => {
        if (st.deliveryStatus === 'delayed') {
          return st;
        }
        return {
          ...st,
          deliveryStatus: 'completed',
          delayReason: undefined,
          delayNote: '',
        };
      }
    );
    finalizeRouteWithReport(activeRoute, updatedStops);
  };

  const handleWholeRouteNo = () => {
    setConfirmWholeRouteModal(false);
    setPartialDeliveryMode(true);
    setScreen('active');
  };

  const handleSavePartialAndCloseRoute = () => {
    if (!activeRoute) return;
    const stopsSnapshot = Array.isArray(activeRoute.stops)
      ? activeRoute.stops
      : [];

    const missingReason = stopsSnapshot.find(
      (s) =>
        s.deliveryStatus === 'delayed' &&
        (!s.delayReason ||
          (s.delayReason === 'Останато' && !String(s.delayNote || '').trim()))
    );
    if (missingReason) {
      onNotify(
        'error',
        'За секоја означена „Не однесена роба“ одбери причина и зачувај.'
      );
      return;
    }

    finalizeRouteWithReport(activeRoute, stopsSnapshot);
  };

  const updateStop = (storeId: string, patch: Partial<DriverRouteStop>) => {
    if (!activeRoute || !Array.isArray(activeRoute.stops)) return;
    const targetId = String(storeId || '');
    if (!targetId) return;

    try {
      onSaveRoute({
        ...activeRoute,
        updatedAt: Date.now(),
        stops: activeRoute.stops.map((st) =>
          String(st?.storeId || '') === targetId ? { ...st, ...patch } : st
        ),
      });
    } catch {
      onNotify('error', 'Настана грешка при промена на статусот.');
    }
  };

  const handleSaveUndeliveredModal = () => {
    if (!undeliveredModal) return;
    if (
      undeliveredModal.reason === 'Останато' &&
      !undeliveredModal.note.trim()
    ) {
      onNotify('error', 'Внеси причина за „Останато“ пред да зачуваш.');
      return;
    }

    updateStop(undeliveredModal.storeId, {
      deliveryStatus: 'delayed',
      delayReason: undeliveredModal.reason as DelayReasonType,
      delayNote: undeliveredModal.note.trim(),
    });
    setUndeliveredModal(null);
    onNotify('success', 'Зачувано како „Не однесена роба“.');
  };

  const handleSaveUnloadedModal = () => {
    if (!unloadedModal) return;
    if (unloadedModal.reason === 'Останато' && !unloadedModal.note.trim()) {
      onNotify('error', 'Внеси причина за „Останато“ пред да зачуваш.');
      return;
    }

    updateStop(unloadedModal.storeId, {
      warehouseStatus: 'unloaded',
      unloadedReason: unloadedModal.reason,
      unloadedNote: unloadedModal.note.trim(),
    });
    setUnloadedModal(null);
    onNotify('success', 'Зачувано како „Не е утоварено“.');
  };

  const finalizeLoadWithReport = (markRemainingAsLoaded: boolean) => {
    if (!activeRoute) return;
    const rawStops = Array.isArray(activeRoute.stops) ? activeRoute.stops : [];
    const totalCount = rawStops.length;
    if (totalCount === 0) return;

    const missingUnloadedReason = rawStops.find(
      (s) =>
        s.warehouseStatus === 'unloaded' &&
        (!s.unloadedReason ||
          (s.unloadedReason === 'Останато' &&
            !String(s.unloadedNote || '').trim()))
    );
    if (missingUnloadedReason) {
      onNotify(
        'error',
        'За секој означен „Не е утоварено“ одбери причина и зачувај.'
      );
      return;
    }

    const updatedAllStops: DriverRouteStop[] = rawStops.map((st) => {
      if (st.warehouseStatus === 'unloaded') {
        return st;
      }
      if (markRemainingAsLoaded || st.warehouseStatus === 'loaded') {
        return {
          ...st,
          warehouseStatus: 'loaded',
        };
      }
      return st;
    });

    const unloadedStops = updatedAllStops.filter(
      (s) => s.warehouseStatus === 'unloaded'
    );
    const loadedCount = Math.max(0, totalCount - unloadedStops.length);
    const loadPct =
      totalCount > 0
        ? Number(((loadedCount / totalCount) * 100).toFixed(1))
        : 100;

    // Ги зачувуваме неутоварените во „Неутоварени од денес“ за да може шоферот да ги врати или уреди подоцна
    if (unloadedStops.length > 0) {
      const nowTs = Date.now();
      updateTodayUnloaded((prev) => {
        const map = new Map<string, TodayUnloadedItem>();
        prev.forEach((item) => map.set(String(item.storeId), item));
        unloadedStops.forEach((s) => {
          map.set(String(s.storeId), {
            storeId: String(s.storeId),
            reason:
              (s.unloadedReason as UnloadedReasonOption) ||
              'Не е спремен во магацин',
            note: s.unloadedNote || '',
            removedAt: nowTs,
          });
        });
        return Array.from(map.values());
      });
    }

    const unloadedSummary = unloadedStops
      .map((s) => {
        const st: any = storeById.get(String(s.storeId));
        const label = `[${st?.code || '—'}] ${st?.name || 'Дуќан'}`;
        const reasonText = s.unloadedReason
          ? s.unloadedReason === 'Останато' && s.unloadedNote
            ? `${s.unloadedReason}: ${s.unloadedNote}`
            : s.unloadedNote
            ? `${s.unloadedReason} (${s.unloadedNote})`
            : s.unloadedReason
          : 'Не е утоварено';
        return `${label} (${reasonText})`;
      })
      .join(' | ');

    const remainingRouteStops = updatedAllStops.filter(
      (s) => s.warehouseStatus !== 'unloaded'
    );

    try {
      onSaveRoute({
        ...activeRoute,
        updatedAt: Date.now(),
        isActive: remainingRouteStops.length > 0,
        fullRouteLoaded: unloadedStops.length === 0,
        stops: remainingRouteStops,
      });

      if (onRecordActivity) {
        onRecordActivity({
          id: `driver-load-report-${activeRoute.id}-${Date.now()}`,
          dateKey: getTodayDateKey(),
          username: driverKey,
          role: 'driver',
          status: `Успешен утовар: ${loadedCount} од ${totalCount} (${loadPct}%)`,
          buttonOutcome:
            unloadedStops.length === 0
              ? 'completed_order'
              : 'passed_no_order',
          reasonLabel:
            unloadedStops.length > 0
              ? `Неутоварени (${unloadedStops.length}): ${unloadedSummary}`
              : 'Цел утовар завршен (100%)',
          privateAdminNote: `Шофер: ${driverKey} | Утовар: ${loadedCount}/${totalCount} (${loadPct}%)`,
        });
      }

      setConfirmLoadModal(false);
      onNotify(
        'success',
        `Успешен утовар: ${loadedCount} од ${totalCount} (${loadPct}%).`
      );
      setScreen('active');
    } catch {
      onNotify('error', 'Настана грешка при зачувување на утоварот.');
    }
  };

  // Враќање на неутоварен дуќан од денес назад во активната рута и во утовар
  const handleRestoreTodayUnloaded = (item: TodayUnloadedItem) => {
    const storeId = String(item.storeId);
    const st: any = storeById.get(storeId);
    const now = Date.now();

    const restoredStop: DriverRouteStop = {
      storeId,
      deliveryStatus: 'pending',
      delayReason: undefined,
      delayNote: '',
      warehouseStatus: 'loaded',
      unloadedReason: undefined,
      unloadedNote: '',
    };

    try {
      if (activeRoute) {
        const exists = (activeRoute.stops || []).some(
          (s) => String(s.storeId) === storeId
        );
        const nextStops = exists
          ? (activeRoute.stops || []).map((s) =>
              String(s.storeId) === storeId ? restoredStop : s
            )
          : [...(activeRoute.stops || []), restoredStop];

        onSaveRoute({
          ...activeRoute,
          updatedAt: now,
          isActive: true,
          stops: nextStops,
        });
      } else {
        onSaveRoute({
          id: `route-${now}`,
          driverUsername: driverKey,
          createdAt: now,
          updatedAt: now,
          isActive: true,
          fullRouteLoaded: true,
          stops: [restoredStop],
        });
      }

      updateTodayUnloaded((prev) =>
        prev.filter((x) => String(x.storeId) !== storeId)
      );
      if (editingTodayUnloadedId === storeId) {
        setEditingTodayUnloadedId(null);
      }
      onNotify(
        'success',
        `Вратен во утовар и рута: [${st?.code || '—'}] ${st?.name || 'Дуќан'}`
      );
    } catch {
      onNotify('error', 'Настана грешка при враќање на дуќанот.');
    }
  };

  const handleSaveTodayUnloadedEdit = (
    storeId: string,
    reason: UnloadedReasonOption,
    note: string
  ) => {
    if (reason === 'Останато' && !note.trim()) {
      onNotify('error', 'Внеси причина за „Останато“.');
      return;
    }
    updateTodayUnloaded((prev) =>
      prev.map((x) =>
        String(x.storeId) === String(storeId)
          ? { ...x, reason, note: note.trim() }
          : x
      )
    );
    setEditingTodayUnloadedId(null);
    onNotify('success', 'Причината е ажурирана.');
  };

  const handleRemoveTodayUnloaded = (storeId: string) => {
    updateTodayUnloaded((prev) =>
      prev.filter((x) => String(x.storeId) !== String(storeId))
    );
    if (editingTodayUnloadedId === storeId) {
      setEditingTodayUnloadedId(null);
    }
    onNotify('success', 'Тргнато од листата неутоварени од денес.');
  };

  const handleNavigateStop = async (stop: DriverRouteStop) => {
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

  const branchPromptModal = branchPrompt ? (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={() => setBranchPrompt(null)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-5 space-y-3 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-600" />
            Одбери подружница
          </div>
          <button
            type="button"
            onClick={() => setBranchPrompt(null)}
            className="p-2 rounded-xl bg-slate-100 text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="text-sm text-slate-600">
          За <b>{branchPrompt.queryLabel}</b> има повеќе подружници:
        </div>
        <div className="space-y-2">
          {branchPrompt.candidates.map((cand: any) => {
            const already = draftStoreIds.includes(String(cand.id));
            return (
              <button
                key={String(cand.id)}
                type="button"
                onClick={() => {
                  addStoreId(String(cand.id));
                  setBranchPrompt(null);
                  onNotify(
                    'success',
                    `Додадена подружница: ${cand.name || cand.code}`
                  );
                }}
                className="w-full text-left rounded-xl border border-slate-200 hover:border-blue-500 hover:bg-blue-50/50 p-3.5 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-base font-extrabold text-slate-900">
                    [{cand.code || '—'}] {cand.name || 'Дуќан'}
                  </div>
                  <div className="text-xs text-slate-500">
                    {[cand.address, cand.city || cand.route, cand.day]
                      .filter(Boolean)
                      .join(' • ')}
                  </div>
                </div>
                <span
                  className={`px-3.5 py-2 rounded-xl text-sm font-extrabold shrink-0 ${
                    already
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-blue-600 text-white'
                  }`}
                >
                  {already ? 'Веќе додаден ✓' : '+ Додади'}
                </span>
              </button>
            );
          })}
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
              Прикажани на мапа:{' '}
              <b>{mapPoints.filter((p) => p.coords).length}</b> /{' '}
              {fullRouteMapIds.length}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFullRouteMapIds(null)}
            className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold inline-flex items-center gap-1.5"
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
                ? 'Се вчитуваат локациите...'
                : 'Нема внесени GPS координати — прикажан е редоследот на точките.'}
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

  const undeliveredPopupModal = undeliveredModal ? (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={() => setUndeliveredModal(null)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-lg font-extrabold text-slate-900">
            Не однесена роба
          </div>
          <button
            type="button"
            onClick={() => setUndeliveredModal(null)}
            className="p-2 rounded-xl bg-slate-100 text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <select
          value={undeliveredModal.reason}
          onChange={(e) =>
            setUndeliveredModal((prev) =>
              prev
                ? {
                    ...prev,
                    reason: e.target.value as UndeliveredReasonOption,
                  }
                : null
            )
          }
          className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900"
        >
          {DELAY_REASONS.map((reason) => (
            <option key={reason} value={reason}>
              {reason}
            </option>
          ))}
        </select>

        <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
          {DELAY_EXPLANATIONS[undeliveredModal.reason]}
        </div>

        <input
          type="text"
          value={undeliveredModal.note}
          onChange={(e) =>
            setUndeliveredModal((prev) =>
              prev ? { ...prev, note: e.target.value } : null
            )
          }
          placeholder={
            undeliveredModal.reason === 'Останато'
              ? 'Внеси причина...'
              : 'Забелешка...'
          }
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
        />

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              updateStop(undeliveredModal.storeId, {
                deliveryStatus: 'pending',
                delayReason: undefined,
                delayNote: '',
              });
              setUndeliveredModal(null);
            }}
            className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold"
          >
            Тргни ознака
          </button>

          <button
            type="button"
            onClick={handleSaveUndeliveredModal}
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-extrabold"
          >
            Зачувај
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const wholeRouteQuestionModal = confirmWholeRouteModal ? (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={() => setConfirmWholeRouteModal(false)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 space-y-4 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-lg font-extrabold text-slate-900">
          Дали останатите од рутата се однесени?
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={handleWholeRouteYes}
            className="py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold"
          >
            Да
          </button>
          <button
            type="button"
            onClick={handleWholeRouteNo}
            className="py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-base font-extrabold"
          >
            Не
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const unloadedPopupModal = unloadedModal ? (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={() => setUnloadedModal(null)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-lg font-extrabold text-slate-900">
            Не е утоварено
          </div>
          <button
            type="button"
            onClick={() => setUnloadedModal(null)}
            className="p-2 rounded-xl bg-slate-100 text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <select
          value={unloadedModal.reason}
          onChange={(e) =>
            setUnloadedModal((prev) =>
              prev
                ? { ...prev, reason: e.target.value as UnloadedReasonOption }
                : null
            )
          }
          className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900"
        >
          {UNLOADED_REASONS.map((reason) => (
            <option key={reason} value={reason}>
              {reason}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={unloadedModal.note}
          onChange={(e) =>
            setUnloadedModal((prev) =>
              prev ? { ...prev, note: e.target.value } : null
            )
          }
          placeholder={
            unloadedModal.reason === 'Останато'
              ? 'Внеси причина...'
              : 'Забелешка...'
          }
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
        />

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setUnloadedModal(null)}
            className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-bold"
          >
            Назад
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                updateStop(unloadedModal.storeId, {
                  warehouseStatus: 'pending',
                  unloadedReason: undefined,
                  unloadedNote: '',
                });
                setUnloadedModal(null);
              }}
              className="px-4 py-2.5 rounded-xl bg-amber-100 text-amber-950 text-sm font-extrabold"
            >
              Бриши
            </button>

            <button
              type="button"
              onClick={handleSaveUnloadedModal}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold"
            >
              Зачувај
            </button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  const confirmLoadQuestionModal = confirmLoadModal ? (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={() => setConfirmLoadModal(false)}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 space-y-4 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-lg font-extrabold text-slate-900">
          Дали останатите дуќани се утоварени?
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => finalizeLoadWithReport(true)}
            className="py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold"
          >
            Да
          </button>
          <button
            type="button"
            onClick={() => finalizeLoadWithReport(false)}
            className="py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-base font-extrabold"
          >
            Не
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Модал за „Неутоварени од денес“ (уредување и враќање во утовар/рута)
  const todayUnloadedModal = todayUnloadedModalOpen ? (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={() => {
        setTodayUnloadedModalOpen(false);
        setEditingTodayUnloadedId(null);
      }}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-5 space-y-3 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <PackageX className="w-5 h-5 text-rose-600" />
            Неутоварени од денес ({todayUnloaded.length})
          </div>
          <button
            type="button"
            onClick={() => {
              setTodayUnloadedModalOpen(false);
              setEditingTodayUnloadedId(null);
            }}
            className="p-2 rounded-xl bg-slate-100 text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {todayUnloaded.length === 0 ? (
          <div className="text-sm text-slate-600 py-4 text-center">
            Нема неутоварени дуќани од денес.
          </div>
        ) : (
          <div className="space-y-2.5">
            {todayUnloaded.map((item) => {
              const st: any = storeById.get(String(item.storeId));
              const isEditing = editingTodayUnloadedId === item.storeId;

              return (
                <div
                  key={item.storeId}
                  className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 space-y-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900">
                      [{st?.code || '—'}] {st?.name || 'Дуќан'}
                    </div>
                    <div className="text-xs font-bold text-rose-900 mt-0.5">
                      {item.reason}
                      {item.note ? ` (${item.note})` : ''}
                    </div>
                  </div>

                  {isEditing ? (
                    <TodayUnloadedInlineEditor
                      item={item}
                      onCancel={() => setEditingTodayUnloadedId(null)}
                      onSave={(newReason, newNote) =>
                        handleSaveTodayUnloadedEdit(
                          item.storeId,
                          newReason,
                          newNote
                        )
                      }
                    />
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleRestoreTodayUnloaded(item)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Врати во утовар / рута
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditingTodayUnloadedId(item.storeId)}
                        className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-extrabold"
                      >
                        Уреди причина
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveTodayUnloaded(item.storeId)}
                        className="px-3 py-2 rounded-xl bg-rose-100 text-rose-800 text-xs font-extrabold"
                      >
                        Избриши
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  ) : null;

  const topBar = (title: string, canBack: boolean) => (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-2.5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500">Шофер: {driverKey}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isSyncing}
          className="px-4 py-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-sm font-bold inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-4 h-4" />
          Освежи
        </button>
        {canBack && (
          <button
            type="button"
            onClick={() => {
              setPartialDeliveryMode(false);
              setScreen('menu');
            }}
            className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-extrabold"
          >
            Назад
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2.5 rounded-xl bg-rose-50 text-rose-700 text-sm font-bold inline-flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          Одјави се
        </button>
      </div>
    </div>
  );

  // ГЛАВНО МЕНИ НА ШОФЕРОТ
  if (screen === 'menu') {
    const activeCount = activeRoute?.stops?.length || 0;
    const loadedCount =
      activeRoute?.stops?.filter((s) => s.warehouseStatus === 'loaded')
        .length || 0;

    return (
      <div className="space-y-4">
        {topBar('Панел за шофер', false)}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[116px] bg-blue-600 hover:bg-blue-700 text-white rounded-2xl p-6 text-left shadow-sm transition-colors flex flex-col justify-center"
          >
            <div className="text-xl font-extrabold">Креирај рута</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPartialDeliveryMode(false);
              setScreen('active');
            }}
            className="min-h-[116px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl p-6 text-left shadow-sm transition-colors flex flex-col justify-center"
          >
            <div className="text-xl font-extrabold">Активна рута</div>
            <div className="text-sm text-emerald-100 mt-1">
              {activeCount > 0 ? `${activeCount} дуќани` : 'Нема активна рута'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('load')}
            className="min-h-[116px] bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-2xl p-6 text-left shadow-sm transition-colors flex flex-col justify-center"
          >
            <div className="text-xl font-extrabold">Утовар</div>
            <div className="text-sm text-amber-950 mt-1">
              {activeCount > 0
                ? `${loadedCount}/${activeCount}`
                : 'Нема рута за утовар'}
            </div>
          </button>
        </div>

        {todayUnloaded.length > 0 && (
          <button
            type="button"
            onClick={() => setTodayUnloadedModalOpen(true)}
            className="w-full rounded-2xl bg-rose-50 hover:bg-rose-100 border-2 border-rose-200 px-4 py-3.5 text-rose-900 text-sm font-extrabold inline-flex items-center justify-center gap-2"
          >
            <PackageX className="w-4 h-4 text-rose-600" />
            Неутоварени од денес ({todayUnloaded.length})
          </button>
        )}

        {fullRouteModal}
        {todayUnloadedModal}
      </div>
    );
  }

  // УТОВАР
  if (screen === 'load') {
    const stops = Array.isArray(activeRoute?.stops) ? activeRoute.stops : [];
    const reversedStopsForLoad = [...stops]
      .map((st, originalIdx) => ({ st, routeNumber: originalIdx + 1 }))
      .reverse();
    const loadedCount = stops.filter(
      (s) => s?.warehouseStatus === 'loaded'
    ).length;
    const unloadedCount = stops.filter(
      (s) => s?.warehouseStatus === 'unloaded'
    ).length;

    return (
      <div className="space-y-4">
        {topBar('Утовар', true)}

        {todayUnloaded.length > 0 && (
          <button
            type="button"
            onClick={() => setTodayUnloadedModalOpen(true)}
            className="w-full rounded-2xl bg-rose-50 hover:bg-rose-100 border-2 border-rose-200 px-4 py-3 text-rose-900 text-sm font-extrabold inline-flex items-center justify-center gap-2"
          >
            <PackageX className="w-4 h-4 text-rose-600" />
            Неутоварени од денес ({todayUnloaded.length}) — Уреди / Врати
          </button>
        )}

        {!activeRoute || stops.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
            <div className="text-base font-bold text-slate-800">
              Нема активна рута за утовар.
            </div>
            <button
              type="button"
              onClick={openCreate}
              className="px-5 py-3 rounded-xl bg-blue-600 text-white text-base font-extrabold"
            >
              Креирај рута
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="text-base font-bold text-slate-900">
                Утоварено: {loadedCount} / {stops.length}
                {unloadedCount > 0 && (
                  <span className="ml-2 text-sm font-extrabold text-rose-700">
                    • Не е утоварено: {unloadedCount}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLoadModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold"
                >
                  Заврши утовар
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPartialDeliveryMode(false);
                    setScreen('active');
                  }}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold"
                >
                  Активна рута
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {reversedStopsForLoad.map(({ st, routeNumber }, loadIdx) => {
                const stopStoreId = String(st?.storeId || '');
                const store: any = stopStoreId
                  ? storeById.get(stopStoreId)
                  : null;
                const isLoaded = st?.warehouseStatus === 'loaded';
                const isUnloaded = st?.warehouseStatus === 'unloaded';
                const note = getStoreNote(store, stopStoreId);

                return (
                  <div
                    key={`load-${stopStoreId || 'item'}-${routeNumber}`}
                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                      isUnloaded
                        ? 'bg-rose-50/70 border-rose-300'
                        : isLoaded
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">
                        {loadIdx + 1}. утовар (#{routeNumber}) — [
                        {String(store?.code || '—')}] {String(store?.name || 'Дуќан')}
                      </div>
                      {note && (
                        <div className="text-sm text-amber-900 font-medium mt-0.5">
                          {note}
                        </div>
                      )}
                      {isUnloaded && (
                        <div className="mt-1 rounded-lg bg-rose-100/90 border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-950">
                          Не е утоварено
                          {st.unloadedReason ? ` • ${st.unloadedReason}` : ''}
                          {st.unloadedNote ? ` (${st.unloadedNote})` : ''}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateStop(stopStoreId, {
                            warehouseStatus: isLoaded ? 'pending' : 'loaded',
                            unloadedReason: undefined,
                            unloadedNote: '',
                          })
                        }
                        className={`px-3.5 py-2.5 rounded-xl text-sm font-extrabold ${
                          isLoaded
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-800 hover:bg-emerald-50'
                        }`}
                      >
                        {isLoaded ? 'Утоварено ✓' : 'Означи утоварено'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setUnloadedModal({
                            storeId: stopStoreId,
                            reason:
                              (st.unloadedReason as UnloadedReasonOption) ||
                              UNLOADED_REASONS[0],
                            note: st.unloadedNote || '',
                          })
                        }
                        className={`px-3.5 py-2.5 rounded-xl text-sm font-extrabold ${
                          isUnloaded
                            ? 'bg-rose-600 text-white'
                            : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                        }`}
                      >
                        Не е утоварено
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {fullRouteModal}
        {unloadedPopupModal}
        {confirmLoadQuestionModal}
        {todayUnloadedModal}
      </div>
    );
  }

  // КРЕИРАЈ / УРЕДИ РУТА
  if (screen === 'create') {
    const draftSet = new Set(draftStoreIds);

    return (
      <div className="space-y-4">
        {topBar('Креирај / уреди рута', true)}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setCodeKeypadValue('');
                setCreateMode('code');
              }}
              className="min-h-[72px] rounded-xl p-3.5 text-left bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-base transition-colors flex flex-col justify-center"
            >
              <span>1. Додај дуќан по шифра</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNameQuery('');
                setCreateMode('name');
              }}
              className="min-h-[72px] rounded-xl p-3.5 text-left bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-base transition-colors flex flex-col justify-center"
            >
              <span>2. Додај дуќан по име</span>
            </button>

            <button
              type="button"
              onClick={() => setCreateMode('camera')}
              className="min-h-[72px] rounded-xl p-3.5 text-left bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-base transition-colors flex flex-col justify-center"
            >
              <span>3. Додај шифри од камера</span>
            </button>

            <button
              type="button"
              onClick={() => setCreateMode('route')}
              className="min-h-[72px] rounded-xl p-3.5 text-left bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors flex flex-col justify-center"
            >
              <span className="font-extrabold text-base">Избор на рута</span>
              <span className="text-xs font-semibold text-slate-900/85 mt-0.5">
                комерцијалист и ден
              </span>
            </button>
          </div>
        </div>

        {/* МОДАЛ ЗА ОПЦИЈА 1: ДОДАЈ ДУЌАН ПО ШИФРА */}
        {createMode === 'code' && (
          <div
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3"
            onClick={() => setCreateMode('none')}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-4 space-y-3 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-base font-extrabold text-slate-900">
                  1. Додај дуќан по шифра
                </div>
                <button
                  type="button"
                  onClick={() => setCreateMode('none')}
                  className="p-2 rounded-xl bg-slate-100 text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="text-2xl font-extrabold tracking-widest min-h-[2rem]">
                  {codeKeypadValue || '—'}
                </div>
                <div className="flex items-center gap-1.5">
                  {codeKeypadValue && (
                    <button
                      type="button"
                      onClick={handleKeypadClear}
                      className="px-3 py-1.5 rounded-lg bg-slate-700 text-white text-xs font-bold"
                    >
                      Исчисти
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleConfirmKeypadCode}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Потврди
                  </button>
                </div>
              </div>

              <div className="bg-slate-100 rounded-xl p-2 grid grid-cols-3 gap-1.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handleKeypadDigit(digit)}
                    className="rounded-xl bg-white active:bg-blue-100 border border-slate-300 text-xl font-extrabold text-slate-900 py-2.5 flex items-center justify-center"
                  >
                    {digit}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={handleKeypadBackspace}
                  aria-label="Избриши последна цифра"
                  className="rounded-xl bg-rose-100 active:bg-rose-200 border border-rose-300 text-rose-900 text-sm font-extrabold py-2.5 flex items-center justify-center gap-1"
                >
                  <Delete className="w-4 h-4" />
                  Бриши
                </button>

                <button
                  type="button"
                  onClick={() => handleKeypadDigit('0')}
                  className="rounded-xl bg-white active:bg-blue-100 border border-slate-300 text-xl font-extrabold text-slate-900 py-2.5 flex items-center justify-center"
                >
                  0
                </button>

                <button
                  type="button"
                  onClick={handleConfirmKeypadCode}
                  className="rounded-xl bg-blue-600 active:bg-blue-700 text-white text-sm font-extrabold py-2.5 flex items-center justify-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  Додади
                </button>
              </div>

              {codeMatches.length > 0 && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {codeMatches.map((st: any) => {
                    const already = draftSet.has(String(st.id));
                    return (
                      <div
                        key={String(st.id)}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-slate-900 truncate">
                            [{st.code || '—'}] {st.name || 'Дуќан'}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {[st.address, st.city || st.route]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            selectStoreWithBranchCheck(
                              st,
                              `Шифра ${st.code || codeKeypadValue}`
                            )
                          }
                          className={`px-3 py-2 rounded-lg text-xs font-extrabold shrink-0 ${
                            already
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-blue-600 text-white'
                          }`}
                        >
                          {already ? 'Додаден ✓' : '+ Додади'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* МОДАЛ ЗА ОПЦИЈА 2: ДОДАЈ ДУЌАН ПО ИМЕ */}
        {createMode === 'name' && (
          <div
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3"
            onClick={() => setCreateMode('none')}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-4 space-y-3 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-base font-extrabold text-slate-900">
                  2. Додај дуќан по име
                </div>
                <button
                  type="button"
                  onClick={() => setCreateMode('none')}
                  className="p-2 rounded-xl bg-slate-100 text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={nameQuery}
                  onChange={(e) => setNameQuery(e.target.value)}
                  placeholder="Име на дуќан..."
                  className="w-full rounded-xl border-2 border-slate-300 focus:border-indigo-500 pl-10 pr-9 py-2.5 text-sm font-semibold bg-white"
                />
                {nameQuery && (
                  <button
                    type="button"
                    onClick={() => setNameQuery('')}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 absolute right-2 top-2"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {nameMatches.length > 0 && (
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {nameMatches.map((st: any) => {
                    const already = draftSet.has(String(st.id));
                    return (
                      <div
                        key={String(st.id)}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-slate-900 truncate">
                            {st.name || 'Дуќан'}{' '}
                            <span className="text-xs font-bold text-indigo-700">
                              [{st.code || '—'}]
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {[st.address, st.city || st.route]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            selectStoreWithBranchCheck(
                              st,
                              st.name || nameQuery
                            )
                          }
                          className={`px-3 py-2 rounded-lg text-xs font-extrabold shrink-0 ${
                            already
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-indigo-600 text-white'
                          }`}
                        >
                          {already ? 'Додаден ✓' : '+ Додади'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* МОДАЛ ЗА ОПЦИЈА 3: ДОДАЈ ШИФРИ ОД КАМЕРА */}
        {createMode === 'camera' && (
          <div
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3"
            onClick={() => setCreateMode('none')}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-4 space-y-3 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-base font-extrabold text-slate-900">
                  3. Додај шифри од камера
                </div>
                <button
                  type="button"
                  onClick={() => setCreateMode('none')}
                  className="p-2 rounded-xl bg-slate-100 text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <label className="px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer">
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

              {isScanningPhoto && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs font-bold text-emerald-900">
                  {scanProgressText || 'Се скенира...'}
                </div>
              )}

              {photoPreview && (
                <img
                  src={photoPreview}
                  alt="Слика со шифри"
                  className="max-h-44 rounded-xl border border-slate-200 object-contain"
                />
              )}

              {detectedSixCodes.length > 0 && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {detectedSixCodes.map((code) => {
                      const checked = selectedScannedCodes.includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => toggleScannedCode(code)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border ${
                            checked
                              ? 'bg-emerald-600 text-white border-emerald-700'
                              : 'bg-white text-slate-800 border-slate-300'
                          }`}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleAddSelectedScannedCodes}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-extrabold"
                  >
                    Додади ({selectedScannedCodes.length})
                  </button>
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={photoCodes}
                  onChange={(e) => setPhotoCodes(e.target.value)}
                  placeholder="6-цифрени шифри..."
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddManualPhotoCodes}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-extrabold"
                >
                  Додади
                </button>
              </div>
            </div>
          </div>
        )}

        {/* МОДАЛ ЗА ОПЦИЈА 4: ИЗБОР НА РУТА (КОМЕРЦИЈАЛИСТ И ДЕН) */}
        {createMode === 'route' && (
          <div
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3"
            onClick={() => setCreateMode('none')}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-4 space-y-3 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-base font-extrabold text-slate-900">
                  Избор на рута
                </div>
                <button
                  type="button"
                  onClick={() => setCreateMode('none')}
                  className="p-2 rounded-xl bg-slate-100 text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {addedBatches.length > 0 && (
                <div className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                  {addedBatches.join(' | ')}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={selectedComm}
                  onChange={(e) => setSelectedComm(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold bg-white"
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
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold bg-white"
                >
                  <option value="">-- Ден --</option>
                  {daysList.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {filteredStores.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={addCurrentGroupToRoute}
                      className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold"
                    >
                      Додај ја цела група ({filteredStores.length})
                    </button>
                    <button
                      type="button"
                      onClick={selectOnlyWithOrder}
                      className="px-3 py-2 rounded-xl bg-amber-100 text-amber-950 text-xs font-extrabold"
                    >
                      Само со нарачка
                    </button>
                    <button
                      type="button"
                      onClick={selectAllFiltered}
                      className="px-3 py-2 rounded-xl bg-emerald-100 text-emerald-950 text-xs font-extrabold"
                    >
                      Селектирај ги сите
                    </button>
                    <button
                      type="button"
                      onClick={deselectAllFiltered}
                      className="px-3 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-extrabold"
                    >
                      Деселектирај ги сите
                    </button>
                  </div>

                  <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {filteredStores.map((s: any) => {
                      const id = String(s.id);
                      const checked = draftSet.has(id);
                      const note = getStoreNote(s, id);
                      const hasOrder = hasStoreOrder(s, id);

                      return (
                        <label
                          key={id}
                          className={`flex items-start gap-2.5 p-3 cursor-pointer ${
                            checked
                              ? 'bg-blue-50/70'
                              : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDraftStore(id)}
                            className="mt-1 w-5 h-5 rounded border-slate-300 text-blue-600"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-sm text-slate-900">
                                [{s.code || '—'}] {s.name || 'Дуќан'}
                              </span>
                              {hasOrder && (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                  Нарачка
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500">
                              {[s.commercialist, s.day]
                                .filter(Boolean)
                                .join(' • ')}
                            </div>
                            {note && (
                              <div className="text-xs text-amber-900 font-medium mt-0.5">
                                {note}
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
          </div>
        )}

        {/* РЕДОСЛЕД НА РУТА */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="text-base font-extrabold text-slate-900">
            Редослед на рута ({draftStoreIds.length})
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {draftStoreIds.length > 0 && (
              <button
                type="button"
                onClick={() => setFullRouteMapIds([...draftStoreIds])}
                className="px-4 py-3 rounded-xl bg-sky-50 text-sky-950 border-2 border-sky-200 text-sm font-extrabold inline-flex items-center justify-center gap-2"
              >
                <MapIcon className="w-4 h-4" />
                Види ја цела рута на мапа
              </button>
            )}
            {draftStoreIds.length > 1 && (
              <button
                type="button"
                onClick={suggestDrivingOrder}
                className="px-4 py-3 rounded-xl bg-indigo-100 text-indigo-950 border border-indigo-200 text-sm font-extrabold inline-flex items-center justify-center gap-2"
              >
                Предложи рута за возење
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveRoute}
            className="w-full px-5 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold shadow-xs"
          >
            Зачувај рута ({draftStoreIds.length})
          </button>

          {draftStoreIds.length > 0 && (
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
                      onFocus={() => handlePositionFocus(idx)}
                      onChange={(e) =>
                        applyStopPositionChange(idx, e.target.value)
                      }
                      onBlur={() => handlePositionBlur(idx)}
                      className="w-12 h-10 text-center rounded-lg border-2 border-blue-400 bg-white px-1.5 text-base font-extrabold text-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 truncate">
                        [{st?.code || '—'}] {st?.name || 'Дуќан'}
                      </div>
                      {note && (
                        <div className="text-xs text-amber-900 font-medium truncate">
                          {note}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => removeStop(idx)}
                      aria-label="Избриши од рута"
                      className="p-2 rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {fullRouteModal}
        {branchPromptModal}
      </div>
    );
  }

  // АКТИВНА РУТА
  const stops = Array.isArray(activeRoute?.stops) ? activeRoute.stops : [];
  const stopStoreIds = stops.map((s) => String(s?.storeId || ''));
  const batches = getRouteBatches(stopStoreIds);
  const hasMultipleBatches = batches.length > 1;
  const undeliveredCount = stops.filter(
    (s) => s?.deliveryStatus === 'delayed'
  ).length;

  return (
    <div className="space-y-4">
      {topBar('Активна рута', !partialDeliveryMode)}

      {todayUnloaded.length > 0 && (
        <button
          type="button"
          onClick={() => setTodayUnloadedModalOpen(true)}
          className="w-full rounded-2xl bg-rose-50 hover:bg-rose-100 border-2 border-rose-200 px-4 py-3 text-rose-900 text-sm font-extrabold inline-flex items-center justify-center gap-2"
        >
          <PackageX className="w-4 h-4 text-rose-600" />
          Неутоварени од денес ({todayUnloaded.length}) — Уреди / Врати
        </button>
      )}

      {!activeRoute || stops.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
          <div className="text-base font-bold text-slate-800">
            Немаш активна рута.
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="px-5 py-3 rounded-xl bg-blue-600 text-white text-base font-extrabold"
          >
            Креирај рута
          </button>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
            {partialDeliveryMode ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPartialDeliveryMode(false);
                    setScreen('menu');
                  }}
                  className="px-4 py-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-base font-extrabold"
                >
                  Назад
                </button>

                <button
                  type="button"
                  onClick={handleSavePartialAndCloseRoute}
                  className="px-4 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold"
                >
                  Измени / Сочувај
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleStartOrContinueNavigation(stopStoreIds)}
                    className="px-4 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-base font-extrabold inline-flex items-center justify-center gap-2"
                  >
                    <Navigation className="w-5 h-5" />
                    {hasMultipleBatches && navStarted
                      ? `Продолжи со рутата (${navBatchIndex + 1}/${
                          batches.length
                        })`
                      : 'Навигација'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setFullRouteMapIds(stopStoreIds)}
                    className="px-4 py-3.5 rounded-xl bg-sky-50 text-sky-950 border-2 border-sky-200 text-base font-extrabold inline-flex items-center justify-center gap-2"
                  >
                    <MapIcon className="w-5 h-5" />
                    Види ја цела рута на мапа
                  </button>

                  <button
                    type="button"
                    onClick={openEditActive}
                    className="sm:col-span-2 px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 text-sm font-extrabold"
                  >
                    Уреди рута
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setConfirmWholeRouteModal(true)}
                    className="px-4 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold"
                  >
                    Заврши
                  </button>

                  <button
                    type="button"
                    onClick={handleDeleteRouteOnly}
                    className="px-4 py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-base font-extrabold"
                  >
                    Бриши рута
                  </button>
                </div>
              </>
            )}

            {undeliveredCount > 0 && (
              <div className="text-xs font-extrabold text-rose-700">
                Не однесена роба: {undeliveredCount} / {stops.length}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            {stops.map((st, idx) => {
              const stopStoreId = String(st?.storeId || '');
              const store: any = stopStoreId
                ? storeById.get(stopStoreId)
                : null;
              const note = getStoreNote(store, stopStoreId);
              const isUndelivered = st?.deliveryStatus === 'delayed';

              return (
                <div
                  key={`stop-${stopStoreId || 'item'}-${idx}`}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    isUndelivered
                      ? 'bg-rose-50/60 border-rose-300'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-base font-extrabold text-slate-900">
                      #{idx + 1} [{String(store?.code || '—')}] {String(store?.name || 'Дуќан')}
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
                        {note}
                      </div>
                    )}
                    {isUndelivered && (
                      <div className="mt-1.5 rounded-xl bg-rose-100/80 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-950">
                        Не однесена роба
                        {st.delayReason ? ` • ${st.delayReason}` : ''}
                        {st.delayNote ? ` (${st.delayNote})` : ''}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleNavigateStop(st)}
                      className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-1.5"
                    >
                      <Navigation className="w-4 h-4" />
                      Навигација
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setUndeliveredModal({
                          storeId: stopStoreId,
                          reason:
                            (st.delayReason as UndeliveredReasonOption) ||
                            DELAY_REASONS[0],
                          note: st.delayNote || '',
                        })
                      }
                      className={`px-4 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center justify-center ${
                        isUndelivered
                          ? 'bg-rose-600 text-white'
                          : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                      }`}
                    >
                      Не однесена роба
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {fullRouteModal}
      {branchPromptModal}
      {undeliveredPopupModal}
      {wholeRouteQuestionModal}
      {todayUnloadedModal}
    </div>
  );
}

function TodayUnloadedInlineEditor({
  item,
  onCancel,
  onSave,
}: {
  item: TodayUnloadedItem;
  onCancel: () => void;
  onSave: (reason: UnloadedReasonOption, note: string) => void;
}) {
  const [reason, setReason] = useState<UnloadedReasonOption>(item.reason);
  const [note, setNote] = useState<string>(item.note);

  return (
    <div className="space-y-2 pt-1">
      <select
        value={reason}
        onChange={(e) => setReason(e.target.value as UnloadedReasonOption)}
        className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
      >
        {UNLOADED_REASONS.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>

      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={
          reason === 'Останато' ? 'Внеси причина...' : 'Забелешка...'
        }
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
      />

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold"
        >
          Откажи
        </button>
        <button
          type="button"
          onClick={() => onSave(reason, note)}
          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-extrabold"
        >
          Зачувај
        </button>
      </div>
    </div>
  );
}
