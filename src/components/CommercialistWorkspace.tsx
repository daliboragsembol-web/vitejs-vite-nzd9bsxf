import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  RefreshCw,
  LogOut,
  Navigation,
  Map as MapIcon,
  X,
  ArrowRight,
  Sparkles,
  ExternalLink,
  RotateCcw,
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
import {
  type CommScreen,
  type SavedCommRouteTemplate,
  type DailyCommRouteOverride,
  WEEKDAYS,
  loadSavedTemplates,
  persistSavedTemplates,
  loadDailyOverrides,
  persistDailyOverrides,
  loadCompletedToday,
  persistCompletedToday,
  makeComboKey,
  makeDailyKey,
  calcDistanceKm,
  isStoreRecord,
} from '../komercijalist-ruta/commRouteStorage';
import ZabeleskaIzvicnikModal from '../zabeleska/ZabeleskaIzvicnikModal';
import RutaStoreCard from '../karticka-na-stop/RutaStoreCard';
import KreirajRutaViews from '../komercijalist-ruta/KreirajRutaViews';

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
  const safeStores = Array.isArray(stores) ? stores.filter(isStoreRecord) : [];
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

  const [noteModalStoreId, setNoteModalStoreId] = useState<string | null>(null);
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

  const [fullRouteMapIds, setFullRouteMapIds] = useState<string[] | null>(
    null
  );

  const allCombinedStores = useMemo(() => {
    const byId = new Map<string, StoreRecord>();
    safeStores.forEach((s) => byId.set(String(s.id), s));
    extraCreatedStores.forEach((s) => {
      if (!byId.has(String(s.id))) byId.set(String(s.id), s);
    });
    return Array.from(byId.values());
  }, [safeStores, extraCreatedStores]);

  const storeById = useMemo(() => {
    const map = new Map<string, StoreRecord>();
    allCombinedStores.forEach((s) => map.set(String(s.id), s));
    return map;
  }, [allCombinedStores]);

  useEffect(() => {
    if (screen !== 'route' || !onRecordActivity) return;
    const plannedStores = activeStoreIds
      .map((id) => storeById.get(String(id)))
      .filter(isStoreRecord);

    return startUserGpsTracking({
      username: commKey,
      role: 'commercialist',
      plannedStores,
      onRecordActivity,
    });
  }, [screen, onRecordActivity, storeById, activeStoreIds, commKey]);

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
    const matched = commercialistsList.find(
      (c) => c.toLowerCase() === commKey.toLowerCase()
    );
    if (!routeComm && matched) setRouteComm(matched);
    if (!createComm && matched) setCreateComm(matched);
  }, [commercialistsList, commKey, routeComm, createComm]);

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

    const saved = savedTemplates[makeComboKey(routeComm, routeDay)];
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

    const saved = savedTemplates[makeComboKey(routeComm, routeDay)];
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
    onNotify('success', 'Вратена е постојаната рута за денес.');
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
      setNavBatchIndex((safeIdx + 1) % batches.length);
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
    onNotify('success', 'Пресметан е најкраткиот редослед за денес.');
  };

  const applyActivePositionChange = (fromIdx: number, rawValue: string) => {
    const clean = rawValue.replace(/[^\d]/g, '');
    setActivePosDrafts((prev) => ({ ...prev, [fromIdx]: clean }));

    if (!clean) return;
    const parsed = Number.parseInt(clean, 10);
    if (Number.isNaN(parsed) || activeStoreIds.length <= 1) return;

    const targetIdx = Math.max(
      0,
      Math.min(activeStoreIds.length - 1, parsed - 1)
    );
    if (targetIdx === fromIdx) {
      setActivePosDrafts({});
      return;
    }

    const copy = [...activeStoreIds];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(targetIdx, 0, moved);
    setActiveStoreIds(copy);
    saveDailyOverrideForToday(copy);
    setActivePosDrafts({});
  };

  const handleToggleCompletedStore = (storeId: string) => {
    setCompletedStoreIds((prev) => {
      const exists = prev.includes(storeId);
      const next = exists
        ? prev.filter((x) => x !== storeId)
        : [...prev, storeId];
      persistCompletedToday(todayKey, next);
      return next;
    });
  };

  const handleSaveNotVisitedReason = (storeId: string, reasonText: string) => {
    const clean = reasonText.trim();
    if (!clean) return;
    setDraftNotes((prev) => ({ ...prev, [storeId]: clean }));
    onSaveCommNote(storeId, commKey, clean);
    onNotify('success', `Зачувано: ${clean}`);
  };

  const getNoteValue = (storeId: string): string => {
    if (Object.prototype.hasOwnProperty.call(draftNotes, storeId)) {
      return draftNotes[storeId];
    }
    return todayNotesMap.get(storeId) || '';
  };

  const handleSaveNoteModal = ({
    storeId,
    noteText,
    phone,
    location,
  }: {
    storeId: string;
    noteText: string;
    phone: string;
    location: string;
  }) => {
    const st: any = storeById.get(storeId);
    setDraftNotes((prev) => ({ ...prev, [storeId]: noteText }));
    onSaveCommNote(storeId, commKey, noteText);

    if (st) {
      const phoneChanged = phone !== String(st?.phone || st?.tel || '').trim();
      const locChanged = location !== String(st?.location || '').trim();
      if (phoneChanged || locChanged) {
        const updated: StoreRecord = {
          ...st,
          phone,
          location,
        };
        onUpdateStore(updated);
        setExtraCreatedStores((prev) =>
          prev.map((item) => (item.id === st.id ? updated : item))
        );
      }
    }

    setNoteModalStoreId(null);
    onNotify('success', 'Зачувано.');
  };

  const handleEnterCreateEditor = () => {
    if (!createComm && !createDay) {
      onNotify('error', 'Избери барем еден филтер.');
      return;
    }
    const matched = filterStoresByCriteria(createComm, createDay);
    const poolIds = matched.map((s) => String(s.id));
    const saved = savedTemplates[makeComboKey(createComm, createDay)];

    if (saved && saved.storeIds.length > 0) {
      const validSaved = saved.storeIds.filter((id) => storeById.has(id));
      setCreatePoolIds(Array.from(new Set([...validSaved, ...poolIds])));
      setCreateSelectedIds(validSaved);
    } else {
      setCreatePoolIds(poolIds);
      setCreateSelectedIds(poolIds);
    }
    setCreatePosDrafts({});
    setScreen('create_edit');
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

  const activeBatches = useMemo(
    () => getRouteBatches(activeStoreIds),
    [activeStoreIds]
  );

  const renderNoteModalWrapper = () => {
    if (!noteModalStoreId) return null;
    const st = storeById.get(noteModalStoreId) || null;
    const anySt: any = st;
    return (
      <ZabeleskaIzvicnikModal
        store={st}
        initialNote={getNoteValue(noteModalStoreId)}
        initialPhone={String(anySt?.phone || anySt?.tel || '').trim()}
        initialLocation={String(anySt?.location || '').trim()}
        onClose={() => setNoteModalStoreId(null)}
        onNotify={onNotify}
        onSave={handleSaveNoteModal}
      />
    );
  };

  const renderFullRouteMapModal = () => {
    if (!fullRouteMapIds) return null;
    const items = fullRouteMapIds.map((id, idx) => {
      const st: any = storeById.get(String(id));
      return {
        index: idx + 1,
        id: String(id),
        code: st?.code || '—',
        name: st?.name || 'Дуќан',
        coords: parseLatLng(st),
        singleUrl: buildSingleStopMapsUrl(String(id), storeById),
      };
    });

    let totalKm = 0;
    const legDistances = items.map((_, i) => {
      if (i === 0 || !items[i - 1].coords || !items[i].coords) return null;
      const d = calcDistanceKm(items[i - 1].coords!, items[i].coords!);
      totalKm += d;
      return d;
    });

    const fullMapsUrl = buildBatchMapsUrl(
      fullRouteMapIds.slice(0, ROUTE_CHUNK_SIZE),
      storeById
    );

    return (
      <div
        className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3"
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
                {totalKm > 0 && `Проценето растојание: ${totalKm.toFixed(1)} km`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFullRouteMapIds(null)}
              className="p-2 rounded-xl bg-slate-100 text-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {fullMapsUrl && (
            <button
              type="button"
              onClick={() => launchExternalUrl(fullMapsUrl)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2"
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
                <div className="text-xs font-extrabold text-slate-900 truncate">
                  #{pt.index}{' '}
                  <span className="text-[10px] font-semibold text-slate-500">
                    [{pt.code}]
                  </span>{' '}
                  {pt.name}
                  {legDistances[idx] !== null && (
                    <span className="text-blue-700 font-bold ml-1.5">
                      (+{legDistances[idx]!.toFixed(1)} km)
                    </span>
                  )}
                </div>
                {pt.singleUrl && (
                  <button
                    type="button"
                    onClick={() => launchExternalUrl(pt.singleUrl!)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-bold"
                  >
                    Мапа
                  </button>
                )}
              </div>
            ))}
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
              Датум: {todayKey} • Вкупно дуќани: {allCombinedStores.length}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              />
              Освежи
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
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
          </button>
        </div>

        {renderNoteModalWrapper()}
        {renderFullRouteMapModal()}
      </div>
    );
  }

  if (
    screen === 'create_select' ||
    screen === 'create_edit' ||
    screen === 'create_new_manual'
  ) {
    return (
      <div className="space-y-3">
        <KreirajRutaViews
          mode={screen}
          commKey={commKey}
          allStores={allCombinedStores}
          storeById={storeById}
          commercialistsList={commercialistsList}
          daysList={daysList}
          createComm={createComm}
          createDay={createDay}
          createPoolIds={createPoolIds}
          createSelectedIds={createSelectedIds}
          createPosDrafts={createPosDrafts}
          onChangeCreateComm={setCreateComm}
          onChangeCreateDay={setCreateDay}
          onBackToMenu={() => setScreen('menu')}
          onBackToCreateSelect={() => setScreen('create_select')}
          onOpenCreateNewManual={() => setScreen('create_new_manual')}
          onEnterCreateEditor={handleEnterCreateEditor}
          onToggleCreateStore={(id) => {
            setCreateSelectedIds((prev) =>
              prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
            );
            setCreatePosDrafts({});
          }}
          onCreateSelectAll={() => {
            setCreateSelectedIds([...createPoolIds]);
            setCreatePosDrafts({});
          }}
          onCreateDeselectAll={() => {
            setCreateSelectedIds([]);
            setCreatePosDrafts({});
          }}
          onApplySuggestedOrderToCreate={() => {
            if (createSelectedIds.length <= 1) return;
            setCreateSelectedIds(
              buildSuggestedOrder(createSelectedIds, storeById)
            );
            setCreatePosDrafts({});
          }}
          onAddStoreToCreate={(st) => {
            const id = String(st.id);
            setCreatePoolIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
            setCreateSelectedIds((prev) =>
              prev.includes(id) ? prev : [...prev, id]
            );
          }}
          onApplyCreatePositionChange={(fromIdx, rawValue) => {
            const clean = rawValue.replace(/[^\d]/g, '');
            setCreatePosDrafts((prev) => ({ ...prev, [fromIdx]: clean }));
            if (!clean) return;
            const parsed = Number.parseInt(clean, 10);
            if (Number.isNaN(parsed) || createSelectedIds.length <= 1) return;
            const targetIdx = Math.max(
              0,
              Math.min(createSelectedIds.length - 1, parsed - 1)
            );
            if (targetIdx === fromIdx) {
              setCreatePosDrafts({});
              return;
            }
            const copy = [...createSelectedIds];
            const [moved] = copy.splice(fromIdx, 1);
            copy.splice(targetIdx, 0, moved);
            setCreateSelectedIds(copy);
            setCreatePosDrafts({});
          }}
          onSavePermanentOnly={() => {
            if (savePermanentTemplate()) {
              onNotify('success', 'Зачувано за стално.');
            }
          }}
          onActivateCreatedRoute={() => {
            if (!savePermanentTemplate()) return;
            const targetDailyKey = makeDailyKey(
              todayKey,
              createComm,
              createDay
            );
            const nextOverrides = { ...dailyOverrides };
            delete nextOverrides[targetDailyKey];
            setDailyOverrides(nextOverrides);
            persistDailyOverrides(nextOverrides);

            setRouteComm(createComm);
            setRouteDay(createDay);
            setActiveStoreIds([...createSelectedIds]);
            setNavBatchIndex(0);
            setNavStarted(false);
            setScreen('route');
            onNotify('success', 'Рутата е зачувана и активирана.');
          }}
          onAddManualStore={({
            comm,
            day,
            name,
            code,
            phone,
            location,
            orderPos,
          }) => {
            const newId = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const record: StoreRecord = {
              id: newId,
              name,
              code,
              phone,
              location: normalizeLocationToDecimal(location),
              day,
              commercialist: comm,
            } as StoreRecord;
            setExtraCreatedStores((prev) => [record, ...prev]);
            onUpdateStore(record);
            const parsedPos = Number.parseInt(orderPos.replace(/[^\d]/g, ''), 10);
            setCreateSelectedIds((prev) => {
              const next = [...prev];
              if (!Number.isNaN(parsedPos) && parsedPos >= 1) {
                next.splice(
                  Math.max(0, Math.min(next.length, parsedPos - 1)),
                  0,
                  newId
                );
              } else {
                next.push(newId);
              }
              return next;
            });
          }}
          onSaveAndActivateManualRoute={(comm, day, ids) => {
            if (ids.length === 0) {
              onNotify('error', 'Додади барем еден дуќан.');
              return;
            }
            const comboKey = makeComboKey(comm, day);
            const nextTemplates = {
              ...savedTemplates,
              [comboKey]: {
                key: comboKey,
                comm,
                day,
                storeIds: ids,
                updatedAt: Date.now(),
              },
            };
            setSavedTemplates(nextTemplates);
            persistSavedTemplates(nextTemplates);
            setRouteComm(comm);
            setRouteDay(day);
            setActiveStoreIds([...ids]);
            setNavBatchIndex(0);
            setNavStarted(false);
            setScreen('route');
            onNotify('success', 'Новата рута е зачувана и активирана.');
          }}
          onOpenFullRouteMap={(ids) => setFullRouteMapIds(ids)}
          onNotify={onNotify}
          filterStoresByCriteria={filterStoresByCriteria}
        />
        {renderNoteModalWrapper()}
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
                ? 'Дневна измена (само за денес)'
                : 'Постојана рута'}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFullRouteMapIds([...activeStoreIds])}
            className="px-3 py-1.5 rounded-xl bg-sky-50 text-sky-900 border border-sky-200 text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <MapIcon className="w-4 h-4" />
            Види ја цела рута на мапа
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
            />
            Освежи
          </button>
          <button
            type="button"
            onClick={() => setScreen('menu')}
            className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
          >
            Мени
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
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

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleStartOrContinueNavigation(activeStoreIds)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm"
          >
            <Navigation className="w-4 h-4" />
            {hasMultipleBatches && navStarted
              ? `Продолжи со рутата (дел ${navBatchIndex + 1}/${activeBatches.length})`
              : 'Навигација'}
          </button>

          <button
            type="button"
            onClick={handleApplySuggestedOrderToActive}
            className="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-900 border border-indigo-200 text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4" />
            Предложи рута (за денес)
          </button>

          {hasDailyOverrideToday && (
            <button
              type="button"
              onClick={handleResetDailyOverrideToPermanent}
              className="px-3 py-2 rounded-xl bg-amber-50 text-amber-950 border border-amber-200 text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Врати постојана рута
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1">
        {activeStoreIds.map((id, idx) => {
          const st = storeById.get(id);
          if (!st) return null;
          return (
            <RutaStoreCard
              key={`${id}-${idx}`}
              store={st}
              index={idx}
              posDraftValue={activePosDrafts[idx]}
              noteValue={getNoteValue(id)}
              isCompleted={completedStoreIds.includes(String(id))}
              singleMapsUrl={buildSingleStopMapsUrl(id, storeById)}
              onPositionChange={applyActivePositionChange}
              onToggleCompleted={handleToggleCompletedStore}
              onSaveNotVisitedReason={handleSaveNotVisitedReason}
              onOpenNavigation={(url) => {
                if (!url) {
                  onNotify('error', 'Нема локација за навигација.');
                  return;
                }
                launchExternalUrl(url);
              }}
              onOpenNoteModal={(targetStore) =>
                setNoteModalStoreId(String(targetStore.id))
              }
            />
          );
        })}
      </div>

      {renderNoteModalWrapper()}
      {renderFullRouteMapModal()}
    </div>
  );
}
