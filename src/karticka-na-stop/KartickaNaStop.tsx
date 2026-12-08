import React from 'react';
import { MapPin, Phone, Navigation, StickyNote, ChevronUp, ChevronDown } from 'lucide-react';
import type { StoreRecord } from '../types/store';

interface KartickaNaStopProps {
  store: StoreRecord;
  index: number;
  totalCount: number;
  status?: string;
  postponeReason?: string;
  noteText?: string;
  branchCount?: number;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onNavigateSingle: () => void;
  onOpenNote: () => void;
  children?: React.ReactNode;
}

export default function KartickaNaStop({
  store,
  index,
  totalCount,
  status = 'pending',
  postponeReason = '',
  noteText = '',
  branchCount = 1,
  onMoveUp,
  onMoveDown,
  onNavigateSingle,
  onOpenNote,
  children,
}: KartickaNaStopProps) {
  const st: any = store;
  const phone = String(st?.phone || st?.tel || '').trim();
  const address = String(st?.address || st?.city || st?.route || '').trim();

  const statusBadge =
    status === 'completed' ? (
      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-extrabold">
        Завршено
      </span>
    ) : status === 'postponed' ? (
      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-950 text-[11px] font-extrabold">
        Одложено{postponeReason ? `: ${postponeReason}` : ''}
      </span>
    ) : (
      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
        Непосетено
      </span>
    );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-extrabold">
              #{index + 1}
            </span>
            <span className="text-xs font-extrabold text-blue-700">
              [{st.code || 'Без шифра'}]
            </span>
            {branchCount > 1 && (
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
                {branchCount} подружници
              </span>
            )}
            {statusBadge}
          </div>

          <div className="text-sm font-extrabold text-slate-900 break-words">
            {st.name || 'Дуќан'}
          </div>

          {address && (
            <div className="text-xs text-slate-600 flex items-center gap-1 break-words">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{address}</span>
            </div>
          )}

          {phone && (
            <div className="text-xs text-slate-700 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <a
                href={`tel:${phone}`}
                className="font-bold text-blue-700 hover:underline"
              >
                {phone}
              </a>
            </div>
          )}

          {noteText && (
            <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-2.5 py-1.5 text-xs text-amber-950 break-words">
              <span className="font-extrabold">Забелешка:</span> {noteText}
            </div>
          )}
        </div>

        {(onMoveUp || onMoveDown) && (
          <div className="flex flex-col gap-1 shrink-0">
            <button
              type="button"
              disabled={!onMoveUp || index === 0}
              onClick={onMoveUp}
              className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-35 text-slate-700"
              aria-label="Помести погоре"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!onMoveDown || index >= totalCount - 1}
              onClick={onMoveDown}
              className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-35 text-slate-700"
              aria-label="Помести подолу"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onNavigateSingle}
          className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
        >
          <Navigation className="w-3.5 h-3.5" />
          Навигација
        </button>

        <button
          type="button"
          onClick={onOpenNote}
          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <StickyNote className="w-3.5 h-3.5" />
          Забелешка
        </button>
      </div>

      {children && <div className="pt-1">{children}</div>}
    </div>
  );
}
