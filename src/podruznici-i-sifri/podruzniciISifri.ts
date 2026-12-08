import React from 'react';
import { Plus } from 'lucide-react';
import type { StoreRecord } from '../types/store';
import type { SearchBranchesResult } from './podruzniciISifri';

interface IzborPodruznicaListaProps {
  searchInfo: SearchBranchesResult;
  onSelectStore: (store: StoreRecord) => void;
  actionLabel?: string;
}

export default function IzborPodruznicaLista({
  searchInfo,
  onSelectStore,
  actionLabel = 'Одбери',
}: IzborPodruznicaListaProps) {
  if (searchInfo.matches.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50 max-h-64 overflow-y-auto">
      {searchInfo.hasMultipleSameCode && (
        <div className="px-3 py-2 bg-amber-50 text-amber-950 text-xs font-extrabold">
          Шифрата [{searchInfo.matchedCodeLabel}] има{' '}
          {searchInfo.matches.length} продажни места — одбери кое име /
          подружница го сакаш:
        </div>
      )}

      {searchInfo.matches.map((st: any) => {
        const subLocationHint = String(
          st?.address || st?.city || st?.route || st?.location || ''
        ).trim();

        return (
          <button
            key={st.id}
            type="button"
            onClick={() => onSelectStore(st)}
            className="w-full px-3 py-2 text-left text-sm flex items-center justify-between hover:bg-blue-50 gap-2"
          >
            <div className="min-w-0 flex-1">
              <div className="font-bold text-slate-900 truncate">
                [{st.code || '—'}] {st.name || 'Дуќан'}
              </div>
              {subLocationHint && (
                <div className="text-xs text-slate-500 truncate">
                  {subLocationHint}
                </div>
              )}
            </div>
            <span className="text-xs font-bold text-blue-700 inline-flex items-center gap-1 shrink-0">
              <Plus className="w-3.5 h-3.5" />
              {actionLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
}
