import React, { useState, useMemo } from 'react';
import {
  Plus,
  Trash2,
  Save,
  Map as MapIcon,
  Crosshair,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import { normalizeLocationToDecimal } from '../predlog-ruta/predlogRuta';
import { searchStoresWithBranches } from '../podruznici-i-sifri/podruzniciISifri';
import IzborPodruznicaLista from '../podruznici-i-sifri/IzborPodruznicaLista';
import { getMissingStoreFields } from './commRouteStorage';

interface KreirajRutaViewsProps {
  mode: 'create_select' | 'create_edit' | 'create_new_manual';
  commKey: string;
  allStores: StoreRecord[];
  storeById: Map<string, StoreRecord>;
  commercialistsList: string[];
  daysList: string[];
  createComm: string;
  createDay: string;
  createPoolIds: string[];
  createSelectedIds: string[];
  createPosDrafts: Record<number, string>;
  onChangeCreateComm: (val: string) => void;
  onChangeCreateDay: (val: string) => void;
  onBackToMenu: () => void;
  onBackToCreateSelect: () => void;
  onOpenCreateNewManual: () => void;
  onEnterCreateEditor: () => void;
  onToggleCreateStore: (id: string) => void;
  onCreateSelectAll: () => void;
  onCreateDeselectAll: () => void;
  onApplySuggestedOrderToCreate: () => void;
  onAddStoreToCreate: (st: StoreRecord) => void;
  onApplyCreatePositionChange: (fromIdx: number, rawValue: string) => void;
  onSavePermanentOnly: () => void;
  onActivateCreatedRoute: () => void;
  onAddManualStore: (payload: {
    comm: string;
    day: string;
    name: string;
    code: string;
    phone: string;
    location: string;
    orderPos: string;
  }) => void;
  onSaveAndActivateManualRoute: (
    comm: string,
    day: string,
    storeIds: string[]
  ) => void;
  onOpenFullRouteMap: (ids: string[]) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  filterStoresByCriteria: (comm: string, day: string) => StoreRecord[];
}

export default function KreirajRutaViews({
  mode,
  commKey,
  allStores,
  storeById,
  commercialistsList,
  daysList,
  createComm,
  createDay,
  createPoolIds,
  createSelectedIds,
  createPosDrafts,
  onChangeCreateComm,
  onChangeCreateDay,
  onBackToMenu,
  onBackToCreateSelect,
  onOpenCreateNewManual,
  onEnterCreateEditor,
  onToggleCreateStore,
  onCreateSelectAll,
  onCreateDeselectAll,
  onApplySuggestedOrderToCreate,
  onAddStoreToCreate,
  onApplyCreatePositionChange,
  onSavePermanentOnly,
  onActivateCreatedRoute,
  onAddManualStore,
  onSaveAndActivateManualRoute,
  onOpenFullRouteMap,
  onNotify,
  filterStoresByCriteria,
}: KreirajRutaViewsProps) {
  const [createSearchInput, setCreateSearchInput] = useState<string>('');

  const [manualComm, setManualComm] = useState<string>(createComm || commKey);
  const [manualDay, setManualDay] = useState<string>(createDay);
  const [manualName, setManualName] = useState<string>('');
  const [manualCode, setManualCode] = useState<string>('');
  const [manualPhone, setManualPhone] = useState<string>('');
  const [manualLocation, setManualLocation] = useState<string>('');
  const [manualOrderPos, setManualOrderPos] = useState<string>('');
  const [manualGpsLoading, setManualGpsLoading] = useState<boolean>(false);
  const [manualDraftStoreIds, setManualDraftStoreIds] = useState<string[]>([]);

  const createSearchInfo = useMemo(
    () => searchStoresWithBranches(allStores, createSearchInput, 25),
    [allStores, createSearchInput]
  );

  const renderMissingBadge = (st: any) => {
    const missing = getMissingStoreFields(st);
    if (missing.length === 0) return null;
    return (
      <div className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-950 leading-tight">
        Недостасува: {missing.join(', ')}.
      </div>
    );
  };

  if (mode === 'create_select') {
    const previewCount = filterStoresByCriteria(createComm, createDay).length;

    return (
      <div className="space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Креирај рута (за стално) — Избор на критериуми
            </h2>
            <p className="text-xs text-slate-500">
              Избери постојана рута за уредување или креирај нова рута со нови
              дуќани.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setManualComm(createComm || commKey);
                setManualDay(createDay);
                onOpenCreateNewManual();
              }}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              Креирај нова рута
            </button>
            <button
              type="button"
              onClick={onBackToMenu}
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
                onChange={(e) => onChangeCreateComm(e.target.value)}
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
                onChange={(e) => onChangeCreateDay(e.target.value)}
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
              onClick={onEnterCreateEditor}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              Продолжи кон листата
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'create_new_manual') {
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
          onNotify('error', 'Не може да се преземе GPS локација.');
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    };

    const handleSubmitManual = (e: React.FormEvent) => {
      e.preventDefault();
      const cleanName = manualName.trim();
      if (!cleanName) {
        onNotify('error', 'Внеси име на дуќан.');
        return;
      }

      const newId = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      onAddManualStore({
        comm: (manualComm || commKey).trim(),
        day: manualDay.trim(),
        name: cleanName,
        code: manualCode.trim(),
        phone: manualPhone.trim(),
        location: normalizeLocationToDecimal(manualLocation),
        orderPos: manualOrderPos,
      });

      const parsedPos = Number.parseInt(manualOrderPos.replace(/[^\d]/g, ''), 10);
      setManualDraftStoreIds((prev) => {
        const next = [...prev];
        if (!Number.isNaN(parsedPos) && parsedPos >= 1) {
          const insertIdx = Math.max(0, Math.min(next.length, parsedPos - 1));
          next.splice(insertIdx, 0, newId);
        } else {
          next.push(newId);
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

    return (
      <div className="space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Креирај нова постојана рута (рачно внесување дуќани)
            </h2>
            <p className="text-xs text-slate-500">
              Внеси име на дуќан, а шифра, телефон, локација и реден број
              пополни ги по потреба.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToCreateSelect}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Назад
          </button>
        </div>

        <form
          onSubmit={handleSubmitManual}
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
                Локација / координати / линк
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={manualLocation}
                  onChange={(e) => setManualLocation(e.target.value)}
                  placeholder="42.0085, 20.9715 или линк"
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
                Реден број во рута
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
              onClick={() =>
                onSaveAndActivateManualRoute(
                  (manualComm || commKey).trim(),
                  manualDay.trim(),
                  manualDraftStoreIds
                )
              }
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
                    #{idx + 1}{' '}
                    <span className="text-[10px] font-semibold text-slate-500">
                      [{st.code || 'Без шифра'}]
                    </span>{' '}
                    {st.name}
                  </div>
                  {renderMissingBadge(st)}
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
      </div>
    );
  }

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
            onClick={() => onOpenFullRouteMap([...createSelectedIds])}
            className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <MapIcon className="w-4 h-4" />
            Види ја цела рута на мапа
          </button>
          <button
            type="button"
            onClick={onBackToCreateSelect}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Смени филтер
          </button>
          <button
            type="button"
            onClick={onBackToMenu}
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
            onClick={onCreateSelectAll}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Селектирај ги сите
          </button>
          <button
            type="button"
            onClick={onCreateDeselectAll}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            Отселектирај ги сите
          </button>
          <button
            type="button"
            onClick={onApplySuggestedOrderToCreate}
            className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Предложи рута
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSavePermanentOnly}
            className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Зачувај рута (за стално)
          </button>
          <button
            type="button"
            onClick={onActivateCreatedRoute}
            className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            Зачувај за стално и активирај
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2 shadow-sm">
        <label className="block text-xs font-bold text-slate-700">
          Додади дуќан по шифра или име
        </label>
        <input
          type="text"
          value={createSearchInput}
          onChange={(e) => setCreateSearchInput(e.target.value)}
          placeholder="Напиши шифра или име на дуќан..."
          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
        />
        {createSearchInput.trim() && (
          <IzborPodruznicaLista
            searchInfo={createSearchInfo}
            onSelectStore={(st) => {
              onAddStoreToCreate(st);
              setCreateSearchInput('');
            }}
            actionLabel="+ Додај"
          />
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2 shadow-sm">
        <div className="text-xs font-extrabold text-emerald-800 uppercase tracking-wide">
          Селектирани за постојана рута ({createSelectedIds.length})
        </div>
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
                  onChange={() => onToggleCreateStore(id)}
                  className="w-4 h-4 rounded border-emerald-400 text-emerald-600 shrink-0"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={posVal}
                  onChange={(e) =>
                    onApplyCreatePositionChange(idx, e.target.value)
                  }
                  className="w-10 text-center rounded-lg border border-emerald-400 bg-white px-1 py-0.5 text-xs font-extrabold text-emerald-950 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    <span className="text-[10px] font-semibold text-slate-500">
                      [{st.code || 'Без шифра'}]
                    </span>{' '}
                    {st.name || 'Дуќан'}
                  </div>
                  {renderMissingBadge(st)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleCreateStore(id)}
                className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold shrink-0"
              >
                Отселектирај
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
