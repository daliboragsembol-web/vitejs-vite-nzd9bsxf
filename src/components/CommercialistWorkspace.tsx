import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Save,
  RefreshCw,
  LogOut,
  Phone,
  Navigation,
  Map as MapIcon,
  X,
  Crosshair,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  UserPlus,
  ExternalLink,
  RotateCcw,
  AlertCircle,
  Check,
  Minus,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import { startUserGpsTracking } from '../utils/gpsTracker';
import type { AppUser, CommercialistDeliveryNote } from '../App';
import { getTodayDateKey } from '../App';
import {
  parseLatLng,
  normalizeLocationToDecimal,
  buildSuggestedOrder,
} from '../predlog-ruta/predlogRuta';
import {
  ROUTE_CHUNK_SIZE,
  buildSingleStopMapsUrl,
  buildBatchMapsUrl,
  getRouteBatches,
  launchExternalUrl,
} from '../navigacija/navigacija';
import { QUICK_NOTE_OPTIONS } from '../zabeleska/ZabeleskaProzorec';
import { searchStoresWithBranches } from '../podruznici-i-sifri/podruzniciISifri';
import IzborPodruznicaLista from '../podruznici-i-sifri/IzborPodruznicaLista';

type CommScreen =
  | 'menu'
  | 'route'
  | 'create_select'
  | 'create_edit'
  | 'create_new_manual';

const SAVED_COMM_ROUTES_KEY = 'ag_sembol_comm_saved_routes_v1';
const DAILY_COMM_ROUTES_KEY = 'ag_sembol_comm_daily_routes_v1';
const COMPLETED_COMM_STORES_KEY = 'ag_sembol_comm_completed_v1';
const CALL_REQUIRED_TEXT = 'Јавување';

const WEEKDAYS = [
  'Понеделник',
  'Вторник',
  'Среда',
  'Четврток',
  'Петок',
  'Сабота',
  'Недела',
];

interface SavedCommRouteTemplate {
  key: string;
  comm: string;
  day: string;
  storeIds: string[];
  updatedAt: number;
}

interface DailyCommRouteOverride {
  key: string;
  dateKey: string;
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
  onRecordActivity?: (entry: any) => void;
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

function loadDailyOverrides(): Record<string, DailyCommRouteOverride> {
  try {
    const raw = localStorage.getItem(DAILY_COMM_ROUTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function persistDailyOverrides(
  overrides: Record<string, DailyCommRouteOverride>
) {
  try {
    localStorage.setItem(DAILY_COMM_ROUTES_KEY, JSON.stringify(overrides));
  } catch {
    // Игнорирај ако локалната меморија е полна
  }
}

function loadCompletedToday(dateKey: string): string[] {
  try {
    const raw = localStorage.getItem(COMPLETED_COMM_STORES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (parsed && parsed.dateKey === dateKey && Array.isArray(parsed.ids)) {
      return parsed.ids.map(String);
    }
    return [];
  } catch {
    return [];
  }
}

function persistCompletedToday(dateKey: string, ids: string[]) {
  try {
    localStorage.setItem(
      COMPLETED_COMM_STORES_KEY,
      JSON.stringify({ dateKey, ids })
    );
  } catch {
    // Игнорирај ако локалната меморија е полна
  }
}

function makeComboKey(comm: string, day: string): string {
  return `${comm.trim().toLowerCase()}|${day.trim().toLowerCase()}`;
}

function makeDailyKey(dateKey: string, comm: string, day: string): string {
  return `${dateKey}|${makeComboKey(comm, day)}`;
}

function cleanPhoneHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '#';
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

function hasCallTag(text: string): boolean {
  return text.toLowerCase().includes(CALL_REQUIRED_TEXT.toLowerCase());
}

function toggleCallTagInText(text: string, checked: boolean): string {
  const parts = text
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const withoutCall = parts.filter(
    (p) => p.toLowerCase() !== CALL_REQUIRED_TEXT.toLowerCase()
  );
  if (checked) {
    return [CALL_REQUIRED_TEXT, ...withoutCall].join(', ');
  }
  return withoutCall.join(', ');
}

export default function CommercialistWorkspace({
  user,
  stores,
  commNotes,
  isSyncing,
  onSaveCommNote,
  onUpdateStore,
  onRecordActivity,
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
  const [dailyOverrides, setDailyOverrides] = useState<
    Record<string, DailyCommRouteOverride>
  >(loadDailyOverrides);
  const [completedStoreIds, setCompletedStoreIds] = useState<string[]>(() =>
    loadCompletedToday(todayKey)
  );

  const [extraCreatedStores, setExtraCreatedStores] = useState<StoreRecord[]>(
    []
  );

  const [routeComm, setRouteComm] = useState<string>('');
  const [routeDay, setRouteDay] = useState<string>('');
  const [activeStoreIds, setActiveStoreIds] = useState<string[]>([]);
  const [activePosDrafts, setActivePosDrafts] = useState<
    Record<number, string>
  >({});

  // Опции за дуќан (црвен минус квадрат доле лево): промена на локација, GPS, реден број
  const [openOptionsStoreId, setOpenOptionsStoreId] = useState<string | null>(
    null
  );
  const [locationDrafts, setLocationDrafts] = useState<Record<string, string>>(
    {}
  );
  const [gpsLoadingStoreId, setGpsLoadingStoreId] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (screen !== 'route' || !onRecordActivity) return;

    const storeMap = new Map<string, StoreRecord>();
    safeStores.forEach((s) => {
      if (s?.id) storeMap.set(String(s.id), s);
    });
    extraCreatedStores.forEach((s) => {
      if (s?.id && !storeMap.has(String(s.id))) {
        storeMap.set(String(s.id), s);
      }
    });

    const plannedStores = (activeStoreIds || [])
      .map((id) => storeMap.get(String(id)))
      .filter((s): s is StoreRecord => Boolean(s));

    return startUserGpsTracking({
      username: commKey,
      role: 'commercialist',
      plannedStores,
      onRecordActivity,
    });
  }, [
    screen,
    onRecordActivity,
    safeStores,
    extraCreatedStores,
    activeStoreIds,
    commKey,
  ]);

  const [noteModalStoreId, setNoteModalStoreId] = useState<string | null>(null);
  const [noteModalText, setNoteModalText] = useState<string>('');
  const [noteModalPhone, setNoteModalPhone] = useState<string>('');
  const [noteModalCallChecked, setNoteModalCallChecked] =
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

  const currentDailyKey = useMemo(
    () => makeDailyKey(todayKey, routeComm, routeDay),
    [todayKey, routeComm, routeDay]
  );

  const hasDailyOverrideToday = useMemo(() => {
    if (!routeComm && !routeDay) return false;
    const item = dailyOverrides[currentDailyKey];
    return Boolean(item && item.dateKey === todayKey && item.storeIds.length > 0);
  }, [dailyOverrides, currentDailyKey, todayKey, routeComm, routeDay]);

  useEffect(() => {
    if (!routeComm && !routeDay) {
      setActiveStoreIds([]);
      return;
    }

    const dailyItem = dailyOverrides[currentDailyKey];
    if (dailyItem && dailyItem.dateKey === todayKey && dailyItem.storeIds.length > 0) {
      const validDaily = dailyItem.storeIds.filter((id) => storeById.has(id));
      if (validDaily.length > 0) {
        setActiveStoreIds(validDaily);
        setActivePosDrafts({});
        setNavBatchIndex(0);
        setNavStarted(false);
        return;
      }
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
  }, [
    routeComm,
    routeDay,
    currentDailyKey,
    todayKey,
    dailyOverrides,
    savedTemplates,
    storeById,
  ]);

  const saveDailyOverrideForToday = (nextIds: string[]) => {
    if (!routeComm && !routeDay) return;
    const nextOverrides: Record<string, DailyCommRouteOverride> = {
      ...dailyOverrides,
      [currentDailyKey]: {
        key: currentDailyKey,
        dateKey: todayKey,
        comm: routeComm,
        day: routeDay,
        storeIds: nextIds,
        updatedAt: Date.now(),
      },
    };
    setDailyOverrides(nextOverrides);
    persistDailyOverrides(nextOverrides);
  };

  const handleResetDailyOverrideToPermanent = () => {
    if (!routeComm && !routeDay) return;
    const nextOverrides = { ...dailyOverrides };
    delete nextOverrides[currentDailyKey];
    setDailyOverrides(nextOverrides);
    persistDailyOverrides(nextOverrides);

    const comboKey = makeComboKey(routeComm, routeDay);
    const saved = savedTemplates[comboKey];
    if (saved && saved.storeIds.length > 0) {
      setActiveStoreIds(saved.storeIds.filter((id) => storeById.has(id)));
    } else {
      setActiveStoreIds(
        filterStoresByCriteria(routeComm, routeDay).map((s) => String(s.id))
      );
    }
    setActivePosDrafts({});
    setNavBatchIndex(0);
    setNavStarted(false);
    onNotify(
      'success',
      'Вратена е постојаната рута за денес (дневните измени се поништени).'
    );
  };

  const handleStartOrContinueNavigation = (storeIds: string[]) => {
    if (!storeIds.length) {
      onNotify('error', 'Нема дуќани во избраната рута.');
      return;
    }
    const batches = getRouteBatches(storeIds);
    const safeIdx = Math.min(navBatchIndex, batches.length - 1);
    const batchIds = batches[safeIdx] || [];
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

  const handleApplySuggestedOrderToActive = () => {
    if (activeStoreIds.length <= 1) return;
    const suggested = buildSuggestedOrder(activeStoreIds, storeById);
    setActiveStoreIds(suggested);
    saveDailyOverrideForToday(suggested);
    setActivePosDrafts({});
    setNavBatchIndex(0);
    setNavStarted(false);
    onNotify(
      'success',
      'Пресметан е најкраткиот редослед за денес (постојаната рута останува непроменета).'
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
    saveDailyOverrideForToday(copy);
    setActivePosDrafts({});
    onNotify(
      'success',
      `Дневна измена за денес: поместено на позиција #${clampedTargetIdx + 1}.`
    );
  };

  const handleToggleCompletedStore = (storeId: string) => {
    const strId = String(storeId);
    setCompletedStoreIds((prev) => {
      const exists = prev.includes(strId);
      const next = exists
        ? prev.filter((item) => item !== strId)
        : [...prev, strId];
      persistCompletedToday(todayKey, next);
      return next;
    });
  };

  const applyStoreLocationValue = (st: StoreRecord, rawValue: string) => {
    const normalizedLoc = normalizeLocationToDecimal(rawValue);
    const updatedStore: StoreRecord = {
      ...st,
      location: normalizedLoc,
    };
    onUpdateStore(updatedStore);
    setExtraCreatedStores((prev) =>
      prev.map((item) => (item.id === st.id ? updatedStore : item))
    );
    setLocationDrafts((prev) => ({ ...prev, [st.id]: normalizedLoc }));
    onNotify(
      'success',
      normalizedLoc
        ? `Зачувана локација: ${normalizedLoc}`
        : 'Локацијата е избришана.'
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
        setLocationDrafts((prev) => ({ ...prev, [st.id]: decimalLoc }));
        setGpsLoadingStoreId(null);
        onNotify(
          'success',
          `Внесена моментална локација (${decimalLoc}) во главната база.`
        );
      },
      () => {
        setGpsLoadingStoreId(null);
        onNotify(
          'error',
          'Не може да се преземе моменталната локација. Провери GPS дозвола.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const getNoteValue = (storeId: string): string => {
    if (Object.prototype.hasOwnProperty.call(draftNotes, storeId)) {
      return draftNotes[storeId];
    }
    return todayNotesMap.get(storeId) || '';
  };

  const handleSelectQuickNoteOption = (optionText: string) => {
    if (optionText.toLowerCase() === CALL_REQUIRED_TEXT.toLowerCase()) {
      setNoteModalCallChecked(true);
    }
    setNoteModalText((prev) => {
      const current = prev.trim();
      if (!current) return optionText;
      if (current.toLowerCase().includes(optionText.toLowerCase())) return prev;
      return `${current}, ${optionText}`;
    });
  };

  const handleToggleCallCheckbox = (checked: boolean) => {
    setNoteModalCallChecked(checked);
    setNoteModalText((prev) => toggleCallTagInText(prev, checked));
  };

  const handleSaveNoteFromModal = () => {
    if (!noteModalStoreId) return;
    const finalNote = toggleCallTagInText(
      noteModalText,
      noteModalCallChecked
    ).trim();
    const trimmedPhone = noteModalPhone.trim();
    const st: any = storeById.get(noteModalStoreId);

    setDraftNotes((prev) => ({ ...prev, [noteModalStoreId]: finalNote }));
    onSaveCommNote(noteModalStoreId, commKey, finalNote);

    if (st && trimmedPhone !== String(st?.phone || st?.tel || '').trim()) {
      const updatedStore: StoreRecord = {
        ...st,
        phone: trimmedPhone,
      };
      onUpdateStore(updatedStore);
      setExtraCreatedStores((prev) =>
        prev.map((item) => (item.id === st.id ? updatedStore : item))
      );
    }

    setNoteModalStoreId(null);
    setNoteModalText('');
    setNoteModalPhone('');
    setNoteModalCallChecked(false);
    onNotify(
      'success',
      finalNote || trimmedPhone
        ? 'Зачувано.'
        : 'Забелешката е избришана.'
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

    onNotify('success', `Додаден дуќан „${cleanName}“.`);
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
      `Новата постојана рута (${manualDraftStoreIds.length} дуќани) е зачувана и активирана.`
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
      'Пресметан е најкраткиот редослед за постојаната рута.'
    );
  };

  const createSearchInfo = useMemo(
    () => searchStoresWithBranches(allCombinedStores, createSearchInput, 25),
    [allCombinedStores, createSearchInput]
  );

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
      `Постојаната рута (${createSelectedIds.length} дуќани) е зачувана за стално.`
    );
  };

  const handleActivateCreatedRoute = () => {
    if (!savePermanentTemplate()) return;
    const targetDailyKey = makeDailyKey(todayKey, createComm, createDay);
    const nextOverrides = { ...dailyOverrides };
    delete nextOverrides[targetDailyKey];
    setDailyOverrides(nextOverrides);
    persistDailyOverrides(nextOverrides);

    setRouteComm(createComm);
    setRouteDay(createDay);
    setActiveStoreIds([...createSelectedIds]);
    setNavBatchIndex(0);
    setNavStarted(false);
    onNotify(
      'success',
      `Постојаната рута е зачувана и активирана (${createSelectedIds.length} дуќани).`
    );
    setScreen('route');
  };

  const activeBatches = useMemo(
    () => getRouteBatches(activeStoreIds),
    [activeStoreIds]
  );

  const renderStoreMissingInfoAlert = (st: any) => {
    const missing: string[] = [];
    if (!String(st?.code || '').trim()) missing.push('шифра');
    if (!parseLatLng(st) && !String(st?.location || '').trim()) {
      missing.push('локација');
    }

    if (missing.length === 0) return null;

    return (
      <div className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
        Недостасува: {missing.join(', ')}.
      </div>
    );
  };

  const renderFullRouteMapModal = () => {
    if (!fullRouteMapIds) return null;

    const items = fullRouteMapIds.map((id, idx) => {
      const st: any = storeById.get(String(id));
      const coords = parseLatLng(st);
      const singleUrl = buildSingleStopMapsUrl(String(id), storeById);
      return {
        index: idx + 1,
        id: String(id),
        code: st?.code || '—',
        name: st?.name || 'Дуќан',
        city: st?.city || st?.address || '',
        coords,
        singleUrl,
      };
    });

    let totalKm = 0;
    const legDistances: Array<number | null> = items.map((_, i) => {
      if (i === 0) return null;
      const prev = items[i - 1].coords;
      const curr = items[i].coords;
      if (!prev || !curr) return null;
      const d = calcDistanceKm(prev, curr);
      totalKm += d;
      return d;
    });

    const withCoordsCount = items.filter((p) => p.coords !== null).length;
    const fullMapsUrl = buildBatchMapsUrl(
      fullRouteMapIds.slice(0, ROUTE_CHUNK_SIZE),
      storeById
    );

    return (
      <div
        className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 md:p-5"
        onClick={() => setFullRouteMapIds(null)}
      >
        <div
          className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-4 space-y-3 shadow-2xl max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-base font-extrabold text-slate-900">
                Преглед на цела рута ({fullRouteMapIds.length} дуќани)
              </div>
              <div className="text-xs text-slate-600">
                Координати: {withCoordsCount}/{fullRouteMapIds.length}
                {totalKm > 0 && (
                  <span>
                    {' '}
                    - Проценето растојание: <b>{totalKm.toFixed(1)} km</b>
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFullRouteMapIds(null)}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {fullMapsUrl && (
            <button
              type="button"
              onClick={() => launchExternalUrl(fullMapsUrl)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              Отвори ја целата рута во Google Maps
            </button>
          )}

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
            {items.map((pt, idx) => (
              <div
                key={`${pt.id}-${pt.index}`}
                className="px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    {pt.index}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      [{pt.code}] {pt.name}
                    </div>
                    {pt.city && (
                      <div className="text-[11px] text-slate-500 truncate">
                        {pt.city}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {pt.coords
                        ? `${pt.coords.lat.toFixed(4)}, ${pt.coords.lng.toFixed(4)}`
                        : 'Нема координати'}
                      {legDistances[idx] !== null && (
                        <span className="text-blue-700 font-bold ml-1.5">
                          (+{legDistances[idx]!.toFixed(1)} km)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {pt.singleUrl && (
                  <button
                    type="button"
                    onClick={() => launchExternalUrl(pt.singleUrl!)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold shrink-0"
                  >
                    Мапа
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setFullRouteMapIds(null)}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-extrabold"
            >
              Затвори
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderNoteModal = () => {
    if (!noteModalStoreId) return null;
    const st: any = storeById.get(noteModalStoreId);
    const storeName = st?.name || 'Дуќан';
    const storeCode = st?.code || '—';

    return (
      <div
        className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        onClick={() => setNoteModalStoreId(null)}
      >
        <div
          className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-4 space-y-3 shadow-xl max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-base font-extrabold text-slate-900 break-words">
              [{storeCode}] {storeName}
            </div>
            <button
              type="button"
              onClick={() => setNoteModalStoreId(null)}
              className="p-1.5 rounded-lg bg-slate-100 text-slate-700 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-700">
              Телефон
            </label>
            <div className="flex items-center gap-2">
              <input
                type="tel"
                value={noteModalPhone}
                onChange={(e) => setNoteModalPhone(e.target.value)}
                placeholder="Внеси или смени телефон..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-500"
              />
              {noteModalPhone.trim() && (
                <a
                  href={cleanPhoneHref(noteModalPhone.trim())}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Повикај
                </a>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={noteModalCallChecked}
              onChange={(e) => handleToggleCallCheckbox(e.target.checked)}
              className="w-4 h-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
            />
            <span className="text-xs font-extrabold text-amber-950">
              Квадрат за јавување
            </span>
          </label>

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-600">
              Избор на текст:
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
            onChange={(e) => {
              const val = e.target.value;
              setNoteModalText(val);
              setNoteModalCallChecked(hasCallTag(val));
            }}
            placeholder="Внеси забелешка за денес..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-500"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setNoteModalStoreId(null)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
            >
              Откажи
            </button>
            <button
              type="button"
              onClick={handleSaveNoteFromModal}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              Зачувај
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (screen === 'menu') {
    return (
      <div className="space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div>
            <h1 className="text-base font-extrabold text-slate-900">
              Комерцијалист — {commKey}
            </h1>
            <p className="text-xs text-slate-500">
              Датум: {todayKey} • Вкупно дуќани во база: {allCombinedStores.length}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              />
              Освежи
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Одјави се
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setScreen('route')}
            className="bg-white hover:bg-blue-50/40 border-2 border-blue-200 rounded-2xl p-4 text-left shadow-sm transition group"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-blue-600 text-white">
                <Navigation className="w-4 h-4" />
              </span>
              <ArrowRight className="w-4 h-4 text-blue-600 group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="mt-2.5 text-base font-extrabold text-slate-900">
              Рута
            </div>
            <div className="mt-0.5 text-xs text-slate-600">
              Дневна рута за денес: редоследот што го менуваш тука важи само
              за денес, забелешки, телефон, локација и навигација.
            </div>
          </button>

          <button
            type="button"
            onClick={() => setScreen('create_select')}
            className="bg-white hover:bg-emerald-50/40 border-2 border-emerald-200 rounded-2xl p-4 text-left shadow-sm transition group"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-600 text-white">
                <Plus className="w-4 h-4" />
              </span>
              <ArrowRight className="w-4 h-4 text-emerald-600 group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="mt-2.5 text-base font-extrabold text-slate-900">
              Креирај рута
            </div>
            <div className="mt-0.5 text-xs text-slate-600">
              Постојана рута за стално: избери дуќани, подреди редослед и
              зачувај за наредните недели.
            </div>
          </button>
        </div>
        {renderNoteModal()}
        {renderFullRouteMapModal()}
      </div>
    );
  }

  if (screen === 'create_select') {
    const previewCount = filterStoresByCriteria(createComm, createDay).length;

    return (
      <div className="space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Креирај рута (за стално) — Избор на критериуми
            </h2>
            <p className="text-xs text-slate-500">
              Овде ја уредуваш постојаната рута што останува за стално, или
              креирај нова рута со нови дуќани.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setManualComm(createComm || commKey);
                setManualDay(createDay);
                setScreen('create_new_manual');
              }}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              Креирај нова рута
            </button>
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
            >
              Назад во мени
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Комерцијалист
              </label>
              <select
                value={createComm}
                onChange={(e) => setCreateComm(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">-- Сите / Неизбрано --</option>
                {commercialistsList.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Ден
              </label>
              <select
                value={createDay}
                onChange={(e) => setCreateDay(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">-- Сите денови --</option>
                {daysList.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="text-xs font-semibold text-slate-600">
              Пронајдени дуќани: <b>{previewCount}</b>
            </span>
            <button
              type="button"
              onClick={handleEnterCreateEditor}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              Продолжи кон листата
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        {renderNoteModal()}
        {renderFullRouteMapModal()}
      </div>
    );
  }

  if (screen === 'create_new_manual') {
    return (
      <div className="space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Креирај нова постојана рута (рачно внесување дуќани)
            </h2>
            <p className="text-xs text-slate-500">
              Внеси име на дуќан (задолжително), а шифра, телефон, локација и
              реден број можеш да ги пополниш веднаш или дополнително.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setScreen('create_select')}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Назад
          </button>
        </div>

        <form
          onSubmit={handleAddManualStoreToNewRoute}
          className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5 shadow-sm"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Комерцијалист
              </label>
              <select
                value={manualComm}
                onChange={(e) => setManualComm(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
              >
                {commercialistsList.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Ден
              </label>
              <select
                value={manualDay}
                onChange={(e) => setManualDay(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
              >
                <option value="">-- Без избран ден --</option>
                {daysList.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Име на дуќан *
              </label>
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="На пр. Маркет Лири"
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Шифра (опционално)
              </label>
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="На пр. 1045"
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Телефон (опционално)
              </label>
              <input
                type="text"
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                placeholder="На пр. 070123456"
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Локација / координати / линк (опционално)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={manualLocation}
                  onChange={(e) => setManualLocation(e.target.value)}
                  placeholder="42.0085, 20.9715 или Google Maps линк"
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                />
                <button
                  type="button"
                  disabled={manualGpsLoading}
                  onClick={handleCaptureManualGps}
                  aria-label="GPS локација"
                  className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-xs font-extrabold shrink-0"
                >
                  <Crosshair className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Реден број во рута (опционално)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={manualOrderPos}
                onChange={(e) =>
                  setManualOrderPos(e.target.value.replace(/[^\d]/g, ''))
                }
                placeholder={`1 - ${manualDraftStoreIds.length + 1}`}
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Додади во новата рута
            </button>

            <button
              type="button"
              onClick={handleSaveAndActivateManualRoute}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              Зачувај за стално и активирај ({manualDraftStoreIds.length})
            </button>
          </div>
        </form>

        <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-1.5 shadow-sm">
          <div className="text-xs font-extrabold text-slate-700">
            Дуќани во новата рута ({manualDraftStoreIds.length}):
          </div>
          {manualDraftStoreIds.length === 0 ? (
            <div className="text-xs text-slate-500 py-2">
              Сè уште нема додадено дуќани во новата рута.
            </div>
          ) : (
            <div className="space-y-1.5">
              {manualDraftStoreIds.map((id, idx) => {
                const st: any = storeById.get(id);
                if (!st) return null;
                return (
                  <div
                    key={`${id}-${idx}`}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900">
                        #{idx + 1} [{st.code || 'Без шифра'}] {st.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Тел: {st.phone || 'нема'} • Лок: {st.location || 'нема'}
                      </div>
                      {renderStoreMissingInfoAlert(st)}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setManualDraftStoreIds((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      aria-label="Избриши"
                      className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {renderNoteModal()}
        {renderFullRouteMapModal()}
      </div>
    );
  }

  if (screen === 'create_edit') {
    const selectedSet = new Set(createSelectedIds);
    const unselectedIds = createPoolIds.filter((id) => !selectedSet.has(id));

    return (
      <div className="space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Постојана рута ({createComm || 'Сите'} • {createDay || 'Сите'})
            </h2>
            <p className="text-xs text-slate-500">
              Селектирани за стално: <b>{createSelectedIds.length}</b> •
              Неселектирани: <b>{unselectedIds.length}</b>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFullRouteMapIds([...createSelectedIds])}
              className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <MapIcon className="w-4 h-4" />
              Види ја цела рута на мапа
            </button>
            <button
              type="button"
              onClick={() => setScreen('create_select')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
            >
              Смени филтер
            </button>
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
            >
              Мени
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCreateSelectAll}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
            >
              Селектирај ги сите
            </button>
            <button
              type="button"
              onClick={handleCreateDeselectAll}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
            >
              Отселектирај ги сите
            </button>
            <button
              type="button"
              onClick={handleApplySuggestedOrderToCreate}
              className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Предложи рута
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSavePermanentOnly}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Зачувај рута (за стално)
            </button>
            <button
              type="button"
              onClick={handleActivateCreatedRoute}
              className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              Зачувај за стално и активирај
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2 shadow-sm">
          <label className="block text-xs font-bold text-slate-700">
            Додади дуќан по шифра или име (поддржува и повеќе места со иста шифра)
          </label>
          <input
            type="text"
            value={createSearchInput}
            onChange={(e) => setCreateSearchInput(e.target.value)}
            placeholder="Напиши шифра (пр. Asstor) или име на дуќан..."
            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
          />
          {createSearchInput.trim() && (
            <IzborPodruznicaLista
              searchInfo={createSearchInfo}
              onSelectStore={handleAddStoreToCreate}
              actionLabel="+ Додај"
            />
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-emerald-800 uppercase tracking-wide">
              Селектирани за постојана рута ({createSelectedIds.length}) — смени
              реден број (1..{createSelectedIds.length})
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCreateSelectAll}
                className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-950 text-[11px] font-extrabold"
              >
                Селектирај сите
              </button>
              <button
                type="button"
                onClick={handleCreateDeselectAll}
                className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-900 text-[11px] font-extrabold"
              >
                Отселектирај сите
              </button>
            </div>
          </div>

          {createSelectedIds.length === 0 ? (
            <div className="text-xs text-slate-500 py-3 text-center border border-dashed border-slate-200 rounded-xl">
              Нема селектирани дуќани во рутата.
            </div>
          ) : (
            <div className="space-y-1.5">
              {createSelectedIds.map((id, idx) => {
                const st: any = storeById.get(id);
                if (!st) return null;
                const posVal =
                  createPosDrafts[idx] !== undefined
                    ? createPosDrafts[idx]
                    : String(idx + 1);

                return (
                  <div
                    key={`${id}-${idx}`}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/30 px-3 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={true}
                        onChange={() => toggleCreateStore(id)}
                        aria-label={`Селектиран ${st.name || 'дуќан'}`}
                        className="w-4 h-4 rounded border-emerald-400 text-emerald-600 shrink-0"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Реден број за ${st.name || 'дуќан'}`}
                        value={posVal}
                        onChange={(e) =>
                          applyCreatePositionChange(idx, e.target.value)
                        }
                        className="w-10 text-center rounded-lg border border-emerald-400 bg-white px-1 py-0.5 text-xs font-extrabold text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-500 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          [{st.code || 'Без шифра'}] {st.name || 'Дуќан'}
                          {(st.address || st.city || st.location) && (
                            <span className="text-slate-500 font-normal ml-1.5">
                              - {st.address || st.city || st.location}
                            </span>
                          )}
                        </div>
                        {renderStoreMissingInfoAlert(st)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleCreateStore(id)}
                      className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold shrink-0"
                    >
                      Отселектирај
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {unselectedIds.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-1.5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                Неселектирани дуќани ({unselectedIds.length})
              </div>
              <button
                type="button"
                onClick={handleCreateSelectAll}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-extrabold"
              >
                Селектирај ги сите
              </button>
            </div>
            <div className="space-y-1.5">
              {unselectedIds.map((id) => {
                const st: any = storeById.get(id);
                if (!st) return null;
                return (
                  <div
                    key={id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() => toggleCreateStore(id)}
                        aria-label={`Селектирај ${st.name || 'дуќан'}`}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          [{st.code || 'Без шифра'}] {st.name || 'Дуќан'}
                          {(st.address || st.city || st.location) && (
                            <span className="text-slate-500 font-normal ml-1.5">
                              - {st.address || st.city || st.location}
                            </span>
                          )}
                        </div>
                        {renderStoreMissingInfoAlert(st)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCreateStore(id)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0"
                    >
                      + Селектирај
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {renderNoteModal()}
        {renderFullRouteMapModal()}
      </div>
    );
  }

  const hasMultipleBatches = activeBatches.length > 1;

  return (
    <div className="space-y-2">
      <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            Рута ({commKey})
          </h2>
          <p className="text-xs text-slate-500">
            Датум: {todayKey} • Вкупно во рута: {activeStoreIds.length} •{' '}
            <span className="font-semibold text-blue-700">
              {hasDailyOverrideToday
                ? 'Активна дневна измена (само за денес)'
                : 'Базна / постојана рута'}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFullRouteMapIds([...activeStoreIds])}
            className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <MapIcon className="w-4 h-4" />
            Види ја цела рута на мапа
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
            />
            Освежи
          </button>
          <button
            type="button"
            onClick={() => setScreen('menu')}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Мени
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Одјави се
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2.5 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Комерцијалист
            </label>
            <select
              value={routeComm}
              onChange={(e) => setRouteComm(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
            >
              <option value="">-- Избери комерцијалист --</option>
              {commercialistsList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Ден
            </label>
            <select
              value={routeDay}
              onChange={(e) => setRouteDay(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
            >
              <option value="">-- Сите денови --</option>
              {daysList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleStartOrContinueNavigation(activeStoreIds)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm"
            >
              <Navigation className="w-4 h-4" />
              {hasMultipleBatches && navStarted
                ? `Продолжи со рутата (дел ${navBatchIndex + 1}/${
                    activeBatches.length
                  })`
                : 'Навигација'}
            </button>

            <button
              type="button"
              onClick={handleApplySuggestedOrderToActive}
              className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              Предложи рута (за денес)
            </button>

            {hasDailyOverrideToday && (
              <button
                type="button"
                onClick={handleResetDailyOverrideToPermanent}
                className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Врати постојана рута
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        {activeStoreIds.map((id, idx) => {
          const st: any = storeById.get(id);
          if (!st) return null;
          const noteVal = getNoteValue(id);
          const isCallMarked = hasCallTag(noteVal);
          const isCompleted = completedStoreIds.includes(String(id));
          const posVal =
            activePosDrafts[idx] !== undefined
              ? activePosDrafts[idx]
              : String(idx + 1);
          const singleMapsUrl = buildSingleStopMapsUrl(id, storeById);
          const isOptionsOpen = openOptionsStoreId === String(st.id);
          const locInputVal =
            locationDrafts[st.id] !== undefined
              ? locationDrafts[st.id]
              : String(st?.location || '').trim();

          return (
            <div
              key={`${id}-${idx}`}
              className={`rounded-xl border px-3 py-2 space-y-1.5 shadow-sm transition ${
                isCompleted
                  ? 'bg-emerald-50/50 border-emerald-200'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                {/* Лева страна: инфо за дуќан + два квадрати доле лево (штикла за завршено и црвен минус за опции) */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-extrabold text-blue-700 shrink-0">
                      #{idx + 1}
                    </span>
                    <div
                      className={`text-xs font-extrabold truncate ${
                        isCompleted
                          ? 'line-through text-slate-500'
                          : 'text-slate-900'
                      }`}
                    >
                      [{st.code || 'Без шифра'}] {st.name || 'Дуќан'}
                    </div>
                  </div>

                  {(st.address || st.city || st.location) && (
                    <div className="text-[11px] text-slate-500 truncate">
                      {st.address || st.city || st.location}
                    </div>
                  )}

                  {noteVal && (
                    <div className="text-[11px] font-semibold text-blue-700 truncate">
                      Забелешка: {noteVal}
                    </div>
                  )}

                  {renderStoreMissingInfoAlert(st)}

                  {/* Два квадрати доле лево: штикла за завршено и црвен минус за опции */}
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleToggleCompletedStore(id)}
                      aria-label="Завршено"
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition ${
                        isCompleted
                          ? 'bg-emerald-600 border-emerald-700 text-white'
                          : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (isOptionsOpen) {
                          setOpenOptionsStoreId(null);
                        } else {
                          setOpenOptionsStoreId(String(st.id));
                          setLocationDrafts((prev) => ({
                            ...prev,
                            [st.id]: String(st?.location || '').trim(),
                          }));
                        }
                      }}
                      aria-label="Опции"
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition ${
                        isOptionsOpen
                          ? 'bg-rose-600 border-rose-700 text-white'
                          : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-600'
                      }`}
                    >
                      <Minus className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                </div>

                {/* Два квадрати горе десно: навигација и извичник за забелешка / јавување */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!singleMapsUrl) {
                        onNotify('error', 'Нема локација за навигација.');
                        return;
                      }
                      launchExternalUrl(singleMapsUrl);
                    }}
                    aria-label="Навигација"
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition ${
                      singleMapsUrl
                        ? 'bg-blue-600 hover:bg-blue-700 border-blue-700 text-white'
                        : 'bg-slate-100 border-slate-200 text-slate-400'
                    }`}
                  >
                    <Navigation className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNoteModalStoreId(id);
                      setNoteModalText(noteVal);
                      setNoteModalPhone(String(st?.phone || st?.tel || '').trim());
                      setNoteModalCallChecked(isCallMarked);
                    }}
                    aria-label="Забелешка и јавување"
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition ${
                      isCallMarked || noteVal
                        ? 'bg-amber-500 hover:bg-amber-600 border-amber-600 text-white'
                        : 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
                    }`}
                  >
                    <AlertCircle className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {isOptionsOpen && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-600">
                        Реден број:
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Реден број за денес ${st.name || 'дуќан'}`}
                        value={posVal}
                        onChange={(e) =>
                          applyActivePositionChange(idx, e.target.value)
                        }
                        className="w-11 text-center rounded-lg border border-blue-300 bg-blue-50/40 px-1 py-1 text-xs font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={gpsLoadingStoreId === st.id}
                      onClick={() => handleCaptureCurrentGps(st)}
                      aria-label="GPS локација"
                      className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-[11px] font-extrabold inline-flex items-center gap-1"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      GPS локација
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      value={locInputVal}
                      onChange={(e) =>
                        setLocationDrafts((prev) => ({
                          ...prev,
                          [st.id]: e.target.value,
                        }))
                      }
                      placeholder="Смени локација: координати (42.0085, 20.9715) или Google Maps линк..."
                      className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => applyStoreLocationValue(st, locInputVal)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold"
                    >
                      Зачувај локација
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {renderNoteModal()}
      {renderFullRouteMapModal()}
    </div>
  );
}
