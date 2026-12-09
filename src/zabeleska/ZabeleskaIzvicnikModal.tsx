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
