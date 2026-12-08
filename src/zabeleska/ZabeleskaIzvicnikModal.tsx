import React, { useState } from 'react';
import { X, Phone, Crosshair, Save } from 'lucide-react';
import type { StoreRecord } from '../types/store';
import { normalizeLocationToDecimal } from '../predlog-ruta/predlogRuta';
import { QUICK_NOTE_OPTIONS } from './ZabeleskaProzorec';
import { cleanPhoneHref } from '../komercijalist-ruta/commRouteStorage';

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
  }) => void;
}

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

  if (!store) return null;

  const st: any = store;
  const storeName = st?.name || 'Дуќан';
  const storeCode = st?.code || '—';

  const handleQuickNote = (opt: string) => {
    setNoteText((prev) => {
      const current = prev.trim();
      if (!current) return opt;
      if (current.toLowerCase().includes(opt.toLowerCase())) return prev;
      return `${current}, ${opt}`;
    });
  };

  const handleCaptureCurrentLocation = () => {
    if (!navigator.geolocation) {
      onNotify('error', 'Уредот не поддржува GPS локација.');
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const decimalLoc = `${pos.coords.latitude}, ${pos.coords.longitude}`;
        setLocation(decimalLoc);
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
    onSave({
      storeId: String(st.id),
      noteText: noteText.trim(),
      phone: phone.trim(),
      location: normalizeLocationToDecimal(location),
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
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Координати или линк..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="button"
            disabled={gpsLoading}
            onClick={handleCaptureCurrentLocation}
            className="w-full px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
          >
            <Crosshair className="w-4 h-4" />
            {gpsLoading ? 'Се презема локација...' : 'Внеси моментална локација'}
          </button>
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
