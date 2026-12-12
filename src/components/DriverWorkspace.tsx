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
  Delete,
  Check,
  Search,
  Building2,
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

  // Опција 1: Шифра со голема нумеричка тастатура
  const [codeKeypadValue, setCodeKeypadValue] = useState('');
  const [keypadExpanded, setKeypadExpanded] = useState(true);

  // Опција 2: Пребарување по име (букви)
  const [nameQuery, setNameQuery] = useState('');

  // Модал за повеќе подружници на иста шифра
  const [branchPrompt, setBranchPrompt] = useState<{
    queryLabel: string;
    candidates: StoreRecord[];
  } | null>(null);

  // Опција 4: Рута по комерцијалист и ден
  const [selectedComm, setSelectedComm] = useState('');
  const [selectedDay, setSelectedDay] = useState('');
  const [selectedCity, setSelectedCity] = useState('');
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
  const lastRouteIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const currentRouteId = activeRoute?.id;
    if (lastRouteIdRef.current !== currentRouteId) {
      lastRouteIdRef.current = currentRouteId;
      setNavBatchIndex(0);
      setNavStarted(false);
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
    setCreateMode('none');
    setDraftStoreIds([]);
    setPositionDrafts({});
    setAddedBatches([]);
    setCodeKeypadValue('');
    setKeypadExpanded(true);
    setNameQuery('');
    setBranchPrompt(null);
    setPhotoPreview('');
    setDetectedSixCodes([]);
    setSelectedScannedCodes([]);
    setPhotoCodes('');
    setInspectedStoreId(null);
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
    setKeypadExpanded(true);
    setNameQuery('');
    setBranchPrompt(null);
    setPhotoPreview('');
    setDetectedSixCodes([]);
    setSelectedScannedCodes([]);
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
      setKeypadExpanded(false);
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
    setScanProgressText('Се подготвува сликата за читање 6-цифрени шифри...');
    setDetectedSixCodes([]);
    setSelectedScannedCodes([]);

    try {
      const processedDataUrl = await preprocessImageForSixDigitOcr(file);
      const Tesseract = await ensureTesseractLoaded();
      setScanProgressText('Се скенира сликата (OCR)...');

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
              setScanProgressText(`Се читаат шифрите: ${pct}%...`);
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
          'Не се пронајдоа 6-цифрени шифри на сликата — можеш да ги внесеш или коригираш рачно подолу.'
        );
      }
    } catch {
      onNotify(
        'error',
        'Настанат е проблем при OCR читање на сликата — внеси ги 6-цифрените шифри рачно подолу.'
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
      onNotify('success', 'Рутата е зачувана.');
      setScreen('active');
    } catch {
      onNotify('error', 'Настана грешка при зачувување на рутата.');
    }
  };

  const handleDeleteOrFinishRoute = () => {
    if (!activeRoute) return;
    if (
      !window.confirm(
        'Дали сакаш да ја завршиш и избришеш активната рута?'
      )
    ) {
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
      onNotify('success', 'Рутата е завршена и избришана.');
      setScreen('menu');
    } catch {
      onNotify('error', 'Настана грешка при завршување на рутата.');
    }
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

  const handleNavigateStop = async (stop: DriverRouteStop, idx: number) => {
    if (idx > 0 && activeRoute) {
      const prevStop = activeRoute.stops[idx - 1];
      if (prevStop && !isStopResolved(prevStop)) {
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
          За <b>{branchPrompt.queryLabel}</b> има повеќе подружници во базата:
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
            className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold"
          >
            Затвори
          </button>
        </div>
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
            onClick={() => setScreen('menu')}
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
    const doneCount =
      activeRoute?.stops?.filter((s) => s.deliveryStatus === 'completed')
        .length || 0;

    return (
      <div className="space-y-4">
        {topBar('Панел за шофер', false)}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <button
            type="button"
            onClick={openCreate}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-2xl p-6 text-left shadow-sm transition-colors"
          >
            <div className="text-xl font-extrabold">Креирај рута</div>
            <div className="text-sm text-blue-100 mt-1">
              Бирај по шифра, име, слика или рута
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
    const stops = Array.isArray(activeRoute?.stops) ? activeRoute.stops : [];
    const reversedStopsForLoad = [...stops]
      .map((st, originalIdx) => ({ st, routeNumber: originalIdx + 1 }))
      .reverse();
    const loadedCount = stops.filter(
      (s) => s?.warehouseStatus === 'loaded'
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
              className="px-5 py-3 rounded-xl bg-blue-600 text-white text-base font-extrabold"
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
                  Редоследот е обратен од рутата — последниот дуќан за достава се
                  товари прв.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScreen('active')}
                className="px-5 py-3 rounded-xl bg-emerald-600 text-white text-sm font-extrabold"
              >
                Оди на активна рута
              </button>
            </div>

            <div className="space-y-2">
              {reversedStopsForLoad.map(({ st, routeNumber }, loadIdx) => {
                const stopStoreId = String(st?.storeId || '');
                const store: any = stopStoreId
                  ? storeById.get(stopStoreId)
                  : null;
                const isLoaded = st?.warehouseStatus === 'loaded';
                const note = getStoreNote(store, stopStoreId);

                return (
                  <div
                    key={`load-${stopStoreId || 'item'}-${routeNumber}`}
                    className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2 ${
                      isLoaded
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900">
                        {loadIdx + 1}. утовар (во рута #{routeNumber}) — [
                        {String(store?.code || '—')}] {String(store?.name || 'Дуќан')}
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
                        updateStop(stopStoreId, {
                          warehouseStatus: isLoaded ? 'pending' : 'loaded',
                        })
                      }
                      className={`px-4 py-2.5 rounded-xl text-sm font-extrabold ${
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

  // КРЕИРАЈ / УРЕДИ РУТА — 4 ГОЛЕМИ МОБИЛНИ ОПЦИИ
  if (screen === 'create') {
    const draftSet = new Set(draftStoreIds);

    return (
      <div className="space-y-4">
        {topBar('Креирај / уреди рута', true)}

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="text-base font-extrabold text-slate-900">
            Одбери начин за додавање дуќани во рутата
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setCreateMode('code');
                setKeypadExpanded(true);
              }}
              className={`rounded-2xl p-4 text-left border-2 transition-colors ${
                createMode === 'code'
                  ? 'bg-blue-600 text-white border-blue-700'
                  : 'bg-blue-50/70 hover:bg-blue-100/70 text-slate-900 border-blue-200'
              }`}
            >
              <div className="text-lg font-extrabold">
                1. Додај дуќан по шифра
              </div>
              <div
                className={`text-xs mt-0.5 ${
                  createMode === 'code' ? 'text-blue-100' : 'text-slate-600'
                }`}
              >
                Големи броеви на половина екран + избор подолу
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCreateMode('name')}
              className={`rounded-2xl p-4 text-left border-2 transition-colors ${
                createMode === 'name'
                  ? 'bg-indigo-600 text-white border-indigo-700'
                  : 'bg-indigo-50/70 hover:bg-indigo-100/70 text-slate-900 border-indigo-200'
              }`}
            >
              <div className="text-lg font-extrabold">
                2. Додај дуќан по име
              </div>
              <div
                className={`text-xs mt-0.5 ${
                  createMode === 'name'
                    ? 'text-indigo-100'
                    : 'text-slate-600'
                }`}
              >
                Пишуваш букви (на пр. „гал“) и бираш од базата
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCreateMode('camera')}
              className={`rounded-2xl p-4 text-left border-2 transition-colors ${
                createMode === 'camera'
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-emerald-50/70 hover:bg-emerald-100/70 text-slate-900 border-emerald-200'
              }`}
            >
              <div className="text-lg font-extrabold">
                3. Додај шифри од камера
              </div>
              <div
                className={`text-xs mt-0.5 ${
                  createMode === 'camera'
                    ? 'text-emerald-100'
                    : 'text-slate-600'
                }`}
              >
                Сликаш и автоматски вади 6-цифрени шифри (004567...)
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCreateMode('route')}
              className={`rounded-2xl p-4 text-left border-2 transition-colors ${
                createMode === 'route'
                  ? 'bg-amber-500 text-slate-950 border-amber-600'
                  : 'bg-amber-50/80 hover:bg-amber-100/80 text-slate-900 border-amber-300'
              }`}
            >
              <div className="text-lg font-extrabold">
                4. Избор од рута (комерцијалист и ден)
              </div>
              <div className="text-xs text-slate-700 mt-0.5">
                Селектирај сите, деселектирај или поединечно
              </div>
            </button>
          </div>
        </div>

        {/* ОПЦИЈА 1: ДОДАЈ ДУЌАН ПО ШИФРА */}
        {createMode === 'code' && (
          <div className="bg-white rounded-2xl border-2 border-blue-200 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-lg font-extrabold text-slate-900">
                1. Додај дуќан по шифра
              </div>
              <button
                type="button"
                onClick={() => setKeypadExpanded((prev) => !prev)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-extrabold"
              >
                {keypadExpanded ? 'Скриј тастатура' : 'Покажи тастатура'}
              </button>
            </div>

            <div className="rounded-2xl bg-slate-900 text-white p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-slate-400">
                  Внесена шифра
                </div>
                <div className="text-3xl font-extrabold tracking-widest min-h-[2.25rem]">
                  {codeKeypadValue || '—'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {codeKeypadValue && (
                  <button
                    type="button"
                    onClick={handleKeypadClear}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-sm font-bold"
                  >
                    Исчисти
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleConfirmKeypadCode}
                  className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-sm font-extrabold inline-flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  Потврди
                </button>
              </div>
            </div>

            {keypadExpanded && (
              <div className="min-h-[42vh] bg-slate-100 rounded-2xl p-3 grid grid-cols-3 gap-2.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handleKeypadDigit(digit)}
                    className="rounded-2xl bg-white active:bg-blue-100 border border-slate-300 shadow-xs text-3xl font-extrabold text-slate-900 py-4 flex items-center justify-center"
                  >
                    {digit}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={handleKeypadBackspace}
                  aria-label="Избриши последна цифра"
                  className="rounded-2xl bg-rose-100 active:bg-rose-200 border border-rose-300 text-rose-900 text-xl font-extrabold py-4 flex items-center justify-center gap-1.5"
                >
                  <Delete className="w-6 h-6" />
                  Бриши
                </button>

                <button
                  type="button"
                  onClick={() => handleKeypadDigit('0')}
                  className="rounded-2xl bg-white active:bg-blue-100 border border-slate-300 shadow-xs text-3xl font-extrabold text-slate-900 py-4 flex items-center justify-center"
                >
                  0
                </button>

                <button
                  type="button"
                  onClick={handleConfirmKeypadCode}
                  className="rounded-2xl bg-blue-600 active:bg-blue-700 text-white text-xl font-extrabold py-4 flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-6 h-6" />
                  Додади
                </button>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-sm font-extrabold text-slate-800">
                Опции за избор и додавање ({codeMatches.length})
              </div>
              {!codeKeypadValue.trim() ? (
                <div className="text-sm text-slate-500 py-3">
                  Стисни на бројките погоре за да се појават дуќаните со таа
                  шифра.
                </div>
              ) : codeMatches.length === 0 ? (
                <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                  Нема дуќан со шифра што содржи „{codeKeypadValue}“.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {codeMatches.map((st: any) => {
                    const already = draftSet.has(String(st.id));
                    return (
                      <div
                        key={String(st.id)}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-base font-extrabold text-slate-900">
                            [{st.code || '—'}] {st.name || 'Дуќан'}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {[st.address, st.city || st.route, st.day]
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
                          className={`px-4 py-2.5 rounded-xl text-sm font-extrabold shrink-0 ${
                            already
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-blue-600 hover:bg-blue-700 text-white'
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

        {/* ОПЦИЈА 2: ДОДАЈ ДУЌАН ПО ИМЕ */}
        {createMode === 'name' && (
          <div className="bg-white rounded-2xl border-2 border-indigo-200 p-4 space-y-3">
            <div className="text-lg font-extrabold text-slate-900">
              2. Додај дуќан по име
            </div>

            <div className="relative">
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                value={nameQuery}
                onChange={(e) => setNameQuery(e.target.value)}
                placeholder="Внеси букви од името на дуќанот (пр. гал)..."
                className="w-full rounded-xl border-2 border-slate-300 focus:border-indigo-500 pl-11 pr-10 py-3 text-base font-semibold bg-white"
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

            {!nameQuery.trim() ? (
              <div className="text-sm text-slate-500 py-3">
                Внеси неколку букви за да ги видиш сите дуќани од базата што
                содржат тие букви.
              </div>
            ) : nameMatches.length === 0 ? (
              <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                Нема пронајден дуќан за „{nameQuery}“.
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {nameMatches.map((st: any) => {
                  const already = draftSet.has(String(st.id));
                  return (
                    <div
                      key={String(st.id)}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-base font-extrabold text-slate-900">
                          {st.name || 'Дуќан'}{' '}
                          <span className="text-sm font-bold text-indigo-700">
                            [{st.code || '—'}]
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {[st.address, st.city || st.route, st.day]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          selectStoreWithBranchCheck(st, st.name || nameQuery)
                        }
                        className={`px-4 py-2.5 rounded-xl text-sm font-extrabold shrink-0 ${
                          already
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-indigo-600 hover:bg-indigo-700 text-white'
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
        )}

        {/* ОПЦИЈА 3: ДОДАЈ ШИФРИ ОД КАМЕРА (6 ЦИФРИ) */}
        {createMode === 'camera' && (
          <div className="bg-white rounded-2xl border-2 border-emerald-200 p-4 space-y-3.5">
            <div className="text-lg font-extrabold text-slate-900">
              3. Додај шифри од камера (6 цифри)
            </div>
            <div className="text-xs text-slate-600">
              Автоматски ги регистрира сите шифри со точно 6 цифри (на пр.{' '}
              <b>004567</b>, <b>000345</b>, <b>000034</b>).
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold inline-flex items-center gap-2 cursor-pointer">
                <Camera className="w-5 h-5" />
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

            {isScanningPhoto && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm font-bold text-emerald-900">
                {scanProgressText || 'Се скенира сликата...'}
              </div>
            )}

            {photoPreview && (
              <img
                src={photoPreview}
                alt="Слика со шифри"
                className="max-h-56 rounded-xl border border-slate-200 object-contain"
              />
            )}

            {detectedSixCodes.length > 0 && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                <div className="text-sm font-extrabold text-slate-900">
                  Регистрирани 6-цифрени шифри ({detectedSixCodes.length}):
                </div>
                <div className="flex flex-wrap gap-2">
                  {detectedSixCodes.map((code) => {
                    const checked = selectedScannedCodes.includes(code);
                    const matchedStores = safeStores.filter((s: any) => {
                      const sCode = String(s.code || '').trim();
                      return (
                        sCode === code ||
                        sCode.replace(/^0+/, '') === code.replace(/^0+/, '')
                      );
                    });
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => toggleScannedCode(code)}
                        className={`px-3.5 py-2 rounded-xl text-sm font-extrabold border ${
                          checked
                            ? 'bg-emerald-600 text-white border-emerald-700'
                            : 'bg-white text-slate-800 border-slate-300'
                        }`}
                      >
                        {code}{' '}
                        <span className="text-xs font-semibold opacity-90">
                          (
                          {matchedStores.length > 0
                            ? matchedStores.length === 1
                              ? matchedStores[0].name || 'ок'
                              : `${matchedStores.length} подр.`
                            : 'нема во база'}
                          )
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleAddSelectedScannedCodes}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-extrabold"
                >
                  Додади ги селектираните 6-цифрени шифри (
                  {selectedScannedCodes.length})
                </button>
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <div className="text-xs font-bold text-slate-600">
                Рачно додавање / корекција на шифри:
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={photoCodes}
                  onChange={(e) => setPhotoCodes(e.target.value)}
                  placeholder="На пр. 004567, 000345, 000034..."
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-base bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddManualPhotoCodes}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-extrabold"
                >
                  Додади
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ОПЦИЈА 4: ИЗБОР ОД РУТА (КОМЕРЦИЈАЛИСТ И ДЕН) */}
        {createMode === 'route' && (
          <div className="bg-white rounded-2xl border-2 border-amber-300 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-lg font-extrabold text-slate-900">
                4. Избор од рута (комерцијалист и ден)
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
                className="rounded-xl border border-slate-300 px-3 py-3 text-sm font-semibold bg-white"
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
                className="rounded-xl border border-slate-300 px-3 py-3 text-sm font-semibold bg-white"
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
                className="rounded-xl border border-slate-300 px-3 py-3 text-sm font-semibold bg-white"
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
                    className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-extrabold"
                  >
                    Додај ја цела група ({filteredStores.length})
                  </button>
                  <button
                    type="button"
                    onClick={selectOnlyWithOrder}
                    className="px-4 py-2.5 rounded-xl bg-amber-100 text-amber-950 text-sm font-extrabold"
                  >
                    Само со нарачка
                  </button>
                  <button
                    type="button"
                    onClick={selectAllFiltered}
                    className="px-4 py-2.5 rounded-xl bg-emerald-100 text-emerald-950 text-sm font-extrabold"
                  >
                    Селектирај ги сите
                  </button>
                  <button
                    type="button"
                    onClick={deselectAllFiltered}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-sm font-extrabold"
                  >
                    Деселектирај ги сите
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
                        className={`flex items-start gap-3 p-3.5 cursor-pointer ${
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
                            <span className="font-extrabold text-slate-900">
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
        )}

        {/* РЕДОСЛЕД НА РУТА И ГОЛЕМИ МОБИЛНИ КОПЧИЊА */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="text-base font-extrabold text-slate-900">
            Редослед на рута ({draftStoreIds.length} дуќани)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {draftStoreIds.length > 0 && (
              <button
                type="button"
                onClick={() => setFullRouteMapIds([...draftStoreIds])}
                className="px-4 py-3.5 rounded-xl bg-sky-50 text-sky-950 border-2 border-sky-200 text-base font-extrabold inline-flex items-center justify-center gap-2"
              >
                <MapIcon className="w-5 h-5" />
                Види ја цела рута на мапа
              </button>
            )}
            {draftStoreIds.length > 1 && (
              <button
                type="button"
                onClick={suggestDrivingOrder}
                className="px-4 py-3.5 rounded-xl bg-indigo-100 text-indigo-950 border border-indigo-200 text-base font-extrabold inline-flex items-center justify-center gap-2"
              >
                Предложи рута за возење
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveRoute}
            className="w-full px-5 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-lg font-extrabold shadow-xs"
          >
            Зачувај рута ({draftStoreIds.length})
          </button>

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
                    className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 flex items-center gap-2.5"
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
                      className="w-12 text-center rounded-lg border border-blue-300 bg-white px-1.5 py-1.5 text-sm font-extrabold text-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                      className="p-2.5 rounded-lg text-rose-600 hover:bg-rose-50"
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

  // АКТИВНА РУТА — ЗГОЛЕМЕНИ КОПЧИЊА + ЗАВРШИ / БРИШИ РУТА + УРЕДИ РУТА
  const stops = Array.isArray(activeRoute?.stops) ? activeRoute.stops : [];
  const stopStoreIds = stops.map((s) => String(s?.storeId || ''));
  const batches = getRouteBatches(stopStoreIds);
  const currentBatch = batches[navBatchIndex] || [];
  const hasMultipleBatches = batches.length > 1;

  const doneCount = stops.filter(
    (s) => s?.deliveryStatus === 'completed'
  ).length;
  const delayedCount = stops.filter(
    (s) => s?.deliveryStatus === 'delayed'
  ).length;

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
            className="px-5 py-3 rounded-xl bg-blue-600 text-white text-base font-extrabold"
          >
            Креирај рута
          </button>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="text-sm font-bold text-slate-800">
              Завршени: {doneCount} • Одложени: {delayedCount} • Вкупно:{' '}
              {stops.length}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleStartOrContinueNavigation(stopStoreIds)}
                className="px-4 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-base font-extrabold inline-flex items-center justify-center gap-2"
              >
                <Navigation className="w-5 h-5" />
                {hasMultipleBatches && navStarted
                  ? `Продолжи со рутата (дел ${navBatchIndex + 1}/${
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
                className="px-4 py-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 text-base font-extrabold inline-flex items-center justify-center"
              >
                Уреди рута
              </button>

              <button
                type="button"
                onClick={handleDeleteOrFinishRoute}
                className="px-4 py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-base font-extrabold inline-flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                Заврши / Бриши рута
              </button>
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
              const stopStoreId = String(st?.storeId || '');
              const store: any = stopStoreId
                ? storeById.get(stopStoreId)
                : null;
              const note = getStoreNote(store, stopStoreId);
              const isDone = st?.deliveryStatus === 'completed';
              const isDelayed = st?.deliveryStatus === 'delayed';

              if (isDone) {
                return (
                  <div
                    key={`stop-${stopStoreId || 'item'}-${idx}`}
                    onClick={() => handleThinRowTap(stopStoreId)}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs font-extrabold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                        #{idx + 1}
                      </span>
                      <span className="text-sm font-bold text-emerald-950 truncate">
                        [{String(store?.code || '—')}] {String(store?.name || 'Дуќан')}
                      </span>
                      <span className="text-xs font-semibold text-emerald-700 shrink-0">
                        - Завршено ✓
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateStop(stopStoreId, {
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
                  key={`stop-${stopStoreId || 'item'}-${idx}`}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    isDelayed
                      ? 'bg-rose-50/40 border-rose-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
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
                          <b>Забелешка:</b> {note}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleNavigateStop(st, idx)}
                      className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Navigation className="w-4 h-4" />
                      Вози
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateStop(stopStoreId, {
                          deliveryStatus: 'completed',
                          delayReason: undefined,
                          delayNote: '',
                        })
                      }
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold"
                    >
                      Завршено
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateStop(stopStoreId, {
                          deliveryStatus: 'delayed',
                          delayReason: st.delayReason || DELAY_REASONS[0],
                        })
                      }
                      className={`px-5 py-2.5 rounded-xl text-sm font-extrabold ${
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
                          updateStop(stopStoreId, {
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
                          updateStop(stopStoreId, {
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
      {branchPromptModal}
    </div>
  );
}
