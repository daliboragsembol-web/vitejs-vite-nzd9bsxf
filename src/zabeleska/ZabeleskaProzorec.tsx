import React, { useState, useEffect } from 'react';
import { X, Save, Crosshair } from 'lucide-react';
import type { StoreRecord } from '../types/store';

export const QUICK_NOTE_OPTIONS = [
  'Нема нарачка',
  'Затворен дуќан',
  'Погрешна локација',
  'Нема пари',
  'Нарачка примена',
  'Да се јави утре',
];

interface ZabeleskaProzorecProps {
  store: StoreRecord | null;
  initialNote: string;
  isGpsLoading: boolean;
  onClose: () => void;
  onSaveNote: (storeId: string, noteText: string) => void;
  onCaptureCurrentGps: (store: StoreRecord) => void;
}

export default function ZabeleskaProzorec({
  store,
  initialNote,
  isGpsLoading,
  onClose,
  onSaveNote,
  onCaptureCurrentGps,
}: ZabeleskaProzorecProps) {
  const [noteText, setNoteText] = useState<string>(initialNote);

  useEffect(() => {
    setNoteText(initialNote);
  }, [store?.id, initialNote]);

  if (!store) return null;

  const st: any = store;

  const handleSelectQuickOption = (optionText: string) => {
    setNoteText((prev) => {
      const current = prev.trim();
      if (!current) return optionText;
      if (current.includes(optionText)) return prev;
      return `${current}, ${optionText}`;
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
            [{st.code || 'Без шифра'}] {st.name || 'Дуќан'}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-100 text-slate-700 shrink-0"
          >
            <X className="w-4 h-4" />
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
                onClick={() => handleSelectQuickOption(opt)}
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
          placeholder="Внеси или дополни забелешка..."
          className="w-full rounded-xl border border-slate-300 p-3 text-sm bg-white focus:outline-none focus:border-blue-500"
        />

        <button
          type="button"
          disabled={isGpsLoading}
          onClick={() => onCaptureCurrentGps(store)}
          className="w-full px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
        >
          <Crosshair className="w-4 h-4" />
          {isGpsLoading
            ? 'Се презема моменталната локација...'
            : 'Внеси ја моменталната локација'}
        </button>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
          >
            Затвори
          </button>
          <button
            type="button"
            onClick={() => onSaveNote(store.id, noteText)}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            Зачувај забелешка
          </button>
        </div>
      </div>
    </div>
  );
}
