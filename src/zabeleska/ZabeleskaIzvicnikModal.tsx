import React, { useState } from 'react';
import {
  X,
  Phone,
  Crosshair,
  Save,
  CheckCircle2,
  AlertTriangle,
  SearchCheck,
} from 'lucide-react';
import type { StoreRecord } from '../types/store';
import {
  normalizeLocationToDecimal,
  parseLatLng,
} from '../predlog-ruta/predlogRuta';
import { QUICK_NOTE_OPTIONS } from './ZabeleskaProzorec';
import {
  cleanPhoneHref,
  calcDistanceKm,
} from '../komercijalist-ruta/commRouteStorage';
import {
  getCachedShortUrlCoords,
  resolveMissingShortUrls,
} from '../navigacija/navigacija';

export interface LocationChangeAuditPayload {
  storeId: string;
  storeCode: string;
  storeName: string;
  oldLocation: string;
  newLocation: string;
  changedAt: string;
}

interface ZabeleskaIzvicnikModalProps {
  store: StoreRecord | null;
  initialNote: string;
  initialPhone: string;
  initialLocation: string;
  onClose: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onSave: (payload: {
    storeId: string;
    noteText: string;
    phone: string;
    location: string;
    locationChange?: LocationChangeAuditPayload;
  }) => void;
}

type CheckResult =
  | {
      status: 'ok';
      distanceMeters: number;
      currentCoordsStr: string;
    }
  | {
      status: 'mismatch';
      distanceMeters: number;
      currentCoordsStr: string;
    }
  | {
      status: 'missing';
      currentCoordsStr: string;
    };

export default function ZabeleskaIzvicnikModal({
  store,
  initialNote,
  initialPhone,
  initialLocation,
  onClose,
  onNotify,
  onSave,
}: ZabeleskaIzvicnikModalProps) {
  const [noteText, setNoteText] = useState<string>(initialNote);
  const [phone, setPhone] = useState<string>(initialPhone);
  const [location, setLocation] = useState<string>(initialLocation);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [checkingLoading, setCheckingLoading] = useState<boolean>(false);
  const [checkResult, setCheckResult] = useState<CheckResult | null>(null);

  if (!store) return null;

  const st: any = store;
  const storeName = String(st?.name || 'Дуќан');
  const storeCode = String(st?.code || '—');
  const originalLocationStr = String(
    initialLocation || st?.location || ''
  ).trim();

  const handleQuickNote = (opt: string) => {
    setNoteText((prev) => {
      const current = prev.trim();
      if (!current) return opt;
      if (current.toLowerCase().includes(opt.toLowerCase())) return prev;
      return `${current}, ${opt}`;
    });
  };

  const getExistingStoreCoords = async (
    rawLoc: string
  ): Promise<{ lat: number; lng: number } | null> => {
    const cleanLoc = String(rawLoc || '').trim();
    if (!cleanLoc) return null;

    const direct = parseLatLng({ ...st, location: cleanLoc });
    if (direct) return direct;

    const cached = getCachedShortUrlCoords(cleanLoc);
    if (cached) return cached;

    if (cleanLoc.startsWith('http://') || cleanLoc.startsWith('https://')) {
      const tempMap = new Map<string, StoreRecord>();
      tempMap.set(String(st.id), { ...st, location: cleanLoc } as StoreRecord);
      await resolveMissingShortUrls([String(st.id)], tempMap);
      return getCachedShortUrlCoords(cleanLoc);
    }

    return null;
  };

  const handleCheckLocation = () => {
    if (!navigator.geolocation) {
      onNotify('error', 'Уредот не поддржува GPS локација.');
      return;
    }

    setCheckingLoading(true);
    setCheckResult(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const current = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        const currentCoordsStr = `${current.lat.toFixed(6)}, ${current.lng.toFixed(6)}`;

        try {
          const existing = await getExistingStoreCoords(location);
          if (!existing) {
            setCheckResult({
              status: 'missing',
              currentCoordsStr,
            });
            setCheckingLoading(false);
            return;
          }

          const distKm = calcDistanceKm(current, existing);
          const distanceMeters = Math.round(distKm * 1000);

          if (distanceMeters <= 80) {
            const normalizedExisting = `${existing.lat}, ${existing.lng}`;
            setLocation(normalizedExisting);
            setCheckResult({
              status: 'ok',
              distanceMeters,
              currentCoordsStr,
            });
            onNotify(
              'success',
              `Локацијата е точна (~${distanceMeters} m од дуќанот) ✓`
            );
          } else {
            setCheckResult({
              status: 'mismatch',
              distanceMeters,
              currentCoordsStr,
            });
          }
        } catch {
          onNotify('error', 'Грешка при споредба на локацијата.');
        } finally {
          setCheckingLoading(false);
        }
      },
      () => {
        setCheckingLoading(false);
        onNotify(
          'error',
          'Не може да се преземе GPS позицијата. Провери дали е вклучена локација.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleApplyCurrentFromCheck = (coordsStr: string) => {
    setLocation(coordsStr);
    setCheckResult({
      status: 'ok',
      distanceMeters: 0,
      currentCoordsStr: coordsStr,
    });
    onNotify('success', `Поставена нова локација: ${coordsStr}`);
  };

  const handleCaptureCurrentLocation = () => {
    if (!navigator.geolocation) {
      onNotify('error', 'Уредот не поддржува GPS локација.');
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const decimalLoc = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
        setLocation(decimalLoc);
        setCheckResult({
          status: 'ok',
          distanceMeters: 0,
          currentCoordsStr: decimalLoc,
        });
        setGpsLoading(false);
        onNotify('success', `Внесена моментална локација: ${decimalLoc}`);
      },
      () => {
        setGpsLoading(false);
        onNotify(
          'error',
          'Не може да се преземе моменталната локација. Провери GPS дозвола.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleSaveClick = () => {
    const normalizedNewLoc = normalizeLocationToDecimal(location);
    const normOld = normalizeLocationToDecimal(originalLocationStr);
    const locationChanged =
      Boolean(normalizedNewLoc) &&
      normalizedNewLoc.trim() !== normOld.trim() &&
      location.trim() !== originalLocationStr;

    const locationChange: LocationChangeAuditPayload | undefined =
      locationChanged
        ? {
            storeId: String(st.id),
            storeCode,
            storeName,
            oldLocation: originalLocationStr || 'Нема локација',
            newLocation: normalizedNewLoc.trim(),
            changedAt: new Date().toISOString(),
          }
        : undefined;

    onSave({
      storeId: String(st.id),
      noteText: noteText.trim(),
      phone: phone.trim(),
      location: normalizedNewLoc,
      locationChange,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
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
            onClick={onClose}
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
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Внеси или смени телефон..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-500"
            />
            {phone.trim() && (
              <a
                href={cleanPhoneHref(phone.trim())}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
              >
                <Phone className="w-3.5 h-3.5" />
                Повикај
              </a>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">
            Локација
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                setCheckResult(null);
              }}
              placeholder="Координати или линк..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={checkingLoading || gpsLoading}
              onClick={handleCheckLocation}
              className="px-3 py-2 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-950 border border-sky-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
            >
              <SearchCheck className="w-4 h-4 shrink-0" />
              {checkingLoading ? 'Се проверува...' : 'Провери локација'}
            </button>

            <button
              type="button"
              disabled={gpsLoading || checkingLoading}
              onClick={handleCaptureCurrentLocation}
              className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
            >
              <Crosshair className="w-4 h-4 shrink-0" />
              {gpsLoading ? 'Се презема...' : 'Внеси моментална'}
            </button>
          </div>

          {checkResult?.status === 'ok' && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-2.5 text-xs text-emerald-950 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>
                <div className="font-extrabold">
                  Локацијата е точна ({checkResult.distanceMeters} m) ✓
                </div>
                <div className="text-[11px] text-emerald-800">
                  Кликни „Зачувај“ долу за да се потврди во базата.
                </div>
              </div>
            </div>
          )}

          {checkResult?.status === 'mismatch' && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 p-2.5 text-xs text-rose-950 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold">
                    Погрешна локација! Оддалечена е ~
                    {checkResult.distanceMeters >= 1000
                      ? `${(checkResult.distanceMeters / 1000).toFixed(1)} km`
                      : `${checkResult.distanceMeters} m`}{' '}
                    од тебе.
                  </div>
                  <div className="text-[11px] text-rose-800">
                    Твоја моментална позиција: {checkResult.currentCoordsStr}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleApplyCurrentFromCheck(checkResult.currentCoordsStr)
                }
                className="w-full py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs"
              >
                Замени со мојата моментална локација
              </button>
            </div>
          )}

          {checkResult?.status === 'missing' && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 text-xs text-amber-950 space-y-2">
              <div className="font-extrabold">
                Овој дуќан сè уште нема валидна локација во базата.
              </div>
              <button
                type="button"
                onClick={() =>
                  handleApplyCurrentFromCheck(checkResult.currentCoordsStr)
                }
                className="w-full py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs"
              >
                Зачувај ја мојата моментална локација ({checkResult.currentCoordsStr})
              </button>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold text-slate-600">
            Избор на текст:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_NOTE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => handleQuickNote(opt)}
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
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder="Внеси забелешка за денес..."
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-500"
        />

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
          >
            Откажи
          </button>
          <button
            type="button"
            onClick={handleSaveClick}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            Зачувај
          </button>
        </div>
      </div>
    </div>
  );
}
