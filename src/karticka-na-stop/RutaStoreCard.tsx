import React, { useState } from 'react';
import { Navigation, AlertCircle, Check, Minus } from 'lucide-react';
import type { StoreRecord } from '../types/store';
import { getMissingStoreFields } from '../komercijalist-ruta/commRouteStorage';

export const PASSED_WITHOUT_ORDER_REASONS = [
  'Не му треба роба',
  'Му треба роба нема пари',
  'Му треба роба блокиран',
  'Одговорното лице за нарачка не е тука',
] as const;

export const NOT_PASSED_REASON = 'Не го поминав';

interface RutaStoreCardProps {
  store: StoreRecord;
  index: number;
  posDraftValue?: string;
  noteValue: string;
  isCompleted: boolean;
  isNotPassed?: boolean;
  singleMapsUrl: string | null;
  onPositionChange: (fromIdx: number, rawValue: string) => void;
  onToggleCompleted: (storeId: string) => void;
  onSaveVisitOutcome: (
    storeId: string,
    payload: {
      outcome: 'passed_no_order' | 'not_passed';
      reasonLabel: string;
      privateAdminNote?: string;
    }
  ) => void;
  onOpenNavigation: (url: string | null) => void;
  onOpenNoteModal: (store: StoreRecord) => void;
}

export default function RutaStoreCard({
  store,
  index,
  posDraftValue,
  noteValue,
  isCompleted,
  isNotPassed = false,
  singleMapsUrl,
  onPositionChange,
  onToggleCompleted,
  onSaveVisitOutcome,
  onOpenNavigation,
  onOpenNoteModal,
}: RutaStoreCardProps) {
  const [optionsOpen, setOptionsOpen] = useState<boolean>(false);
  const [otherOpen, setOtherOpen] = useState<boolean>(false);
  const [otherText, setOtherText] = useState<string>('');

  const st: any = store;
  const posVal =
    posDraftValue !== undefined ? posDraftValue : String(index + 1);
  const missingFields = getMissingStoreFields(st);

  const handleSelectReason = (reason: string) => {
    if (reason === NOT_PASSED_REASON) {
      onSaveVisitOutcome(String(st.id), {
        outcome: 'not_passed',
        reasonLabel: NOT_PASSED_REASON,
      });
    } else {
      onSaveVisitOutcome(String(st.id), {
        outcome: 'passed_no_order',
        reasonLabel: reason,
      });
    }
    setOtherOpen(false);
    setOptionsOpen(false);
  };

  const handleSaveOther = () => {
    const clean = otherText.trim();
    if (!clean) return;
    onSaveVisitOutcome(String(st.id), {
      outcome: 'passed_no_order',
      reasonLabel: 'Останато',
      privateAdminNote: clean,
    });
    setOtherText('');
    setOtherOpen(false);
    setOptionsOpen(false);
  };

  return (
    <div
      className={`rounded-lg border px-2 py-1 space-y-0.5 shadow-2xs transition ${
        isCompleted
          ? 'bg-emerald-50/50 border-emerald-200'
          : isNotPassed
          ? 'bg-slate-50 border-slate-300'
          : 'bg-white border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <input
              type="text"
              inputMode="numeric"
              aria-label={`Реден број за денес ${st?.name || 'дуќан'}`}
              value={posVal}
              onChange={(e) => onPositionChange(index, e.target.value)}
              className="w-6 h-6 text-center rounded-md border border-blue-300 bg-blue-50/40 text-[11px] font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 shrink-0 leading-none"
            />
            <div
              className={`text-xs font-extrabold truncate leading-tight ${
                isCompleted
                  ? 'line-through text-slate-500'
                  : 'text-slate-900'
              }`}
            >
              <span className="text-[10px] font-semibold text-slate-500">
                [{st?.code || 'Без шифра'}]
              </span>{' '}
              {st?.name || 'Дуќан'}
            </div>
          </div>

          {noteValue && (
            <div className="text-[10px] font-semibold text-blue-700 truncate leading-none">
              Забелешка: {noteValue}
            </div>
          )}

          {missingFields.length > 0 && (
            <div className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-950 leading-none">
              Недостасува: {missingFields.join(', ')}.
            </div>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleCompleted(String(st.id))}
              aria-label="Поминат со нарачка"
              className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition ${
                isCompleted
                  ? 'bg-emerald-600 border-emerald-700 text-white'
                  : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setOptionsOpen((prev) => !prev)}
              aria-label="Опции"
              className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition ${
                optionsOpen || isNotPassed
                  ? 'bg-rose-600 border-rose-700 text-white'
                  : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-600'
              }`}
            >
              <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onOpenNavigation(singleMapsUrl)}
            aria-label="Навигација"
            className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition ${
              singleMapsUrl
                ? 'bg-blue-600 hover:bg-blue-700 border-blue-700 text-white'
                : 'bg-slate-100 border-slate-200 text-slate-400'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onOpenNoteModal(store)}
            aria-label="Забелешка"
            className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition ${
              noteValue
                ? 'bg-amber-500 hover:bg-amber-600 border-amber-600 text-white'
                : 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {optionsOpen && (
        <div className="pt-1 border-t border-slate-100 space-y-1">
          <div className="flex flex-wrap gap-1">
            {PASSED_WITHOUT_ORDER_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => handleSelectReason(reason)}
                className="px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-900 border border-rose-200 text-[10px] font-bold"
              >
                {reason}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setOtherOpen((prev) => !prev)}
              className="px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-[10px] font-bold"
            >
              Останато
            </button>

            <button
              type="button"
              onClick={() => handleSelectReason(NOT_PASSED_REASON)}
              className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-bold"
            >
              {NOT_PASSED_REASON}
            </button>
          </div>

          {otherOpen && (
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={otherText}
                onChange={(e) => setOtherText(e.target.value)}
                placeholder="Текст за админ извештај..."
                className="flex-1 rounded-md border border-slate-300 px-2 py-0.5 text-[10px] bg-white focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={handleSaveOther}
                className="px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-extrabold shrink-0"
              >
                Зачувај
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
