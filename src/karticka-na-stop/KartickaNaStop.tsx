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
      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-extrabold leading-none">
        Завршено
      </span>
    ) : status === 'postponed' ? (
      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-[10px] font-extrabold leading-none">
        Одложено{postponeReason ? `: ${postponeReason}` : ''}
      </span>
    ) : (
      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold leading-none">
        Непосетено
      </span>
    );

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 shadow-2xs space-y-1">
      <div className="flex items-start justify-between gap-1.5">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1 leading-tight">
            <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-extrabold leading-none">
              #{index + 1}
            </span>
            <span className="text-[11px] font-extrabold text-blue-700 leading-none">
              [{st.code || 'Без шифра'}]
            </span>
            {branchCount > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold leading-none">
                {branchCount} подр.
              </span>
            )}
            {statusBadge}
          </div>

          <div className="text-[13px] font-extrabold text-slate-900 leading-tight break-words">
            {st.name || 'Дуќан'}
          </div>

          {(address || phone) && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600 leading-tight">
              {address && (
                <span className="inline-flex items-center gap-1 min-w-0">
                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate">{address}</span>
                </span>
              )}
              {phone && (
                <a
                  href={`tel:${phone}`}
                  className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline shrink-0"
                >
                  <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>{phone}</span>
                </a>
              )}
            </div>
          )}

          {noteText && (
            <div className="rounded bg-amber-50/90 border border-amber-200 px-2 py-0.5 text-[11px] text-amber-950 leading-tight break-words">
              <span className="font-extrabold">Забелешка:</span> {noteText}
            </div>
          )}
        </div>

        {(onMoveUp || onMoveDown) && (
          <div className="flex flex-col gap-0.5 shrink-0">
            <button
              type="button"
              disabled={!onMoveUp || index === 0}
              onClick={onMoveUp}
              className="p-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-35 text-slate-700"
              aria-label="Помести погоре"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!onMoveDown || index >= totalCount - 1}
              onClick={onMoveDown}
              className="p-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-35 text-slate-700"
              aria-label="Помести подолу"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onNavigateSingle}
            className="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 leading-none"
          >
            <Navigation className="w-3 h-3" />
            Навигација
          </button>

          <button
            type="button"
            onClick={onOpenNote}
            className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 leading-none"
          >
            <StickyNote className="w-3 h-3" />
            Забелешка
          </button>
        </div>

        {children && <div className="flex items-center gap-1">{children}</div>}
      </div>
    </div>
  );
}
