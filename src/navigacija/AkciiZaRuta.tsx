import React from 'react';
import { Sparkles, Navigation, Route } from 'lucide-react';

interface AkciiZaRutaProps {
  totalStops: number;
  batches: string[][];
  onSuggestRouteOrder: () => void;
  onNavigateAll: () => void;
  onNavigateBatch: (batchIndex: number) => void;
}

export default function AkciiZaRuta({
  totalStops,
  batches,
  onSuggestRouteOrder,
  onNavigateAll,
  onNavigateBatch,
}: AkciiZaRutaProps) {
  if (totalStops === 0) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onSuggestRouteOrder}
          className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-extrabold inline-flex items-center gap-1.5"
        >
          <Sparkles className="w-4 h-4" />
          Предложи рута
        </button>

        <button
          type="button"
          onClick={onNavigateAll}
          className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
        >
          <Navigation className="w-4 h-4" />
          Навигација ({totalStops})
        </button>
      </div>

      {batches.length > 1 && (
        <div className="space-y-1.5 pt-1 border-t border-slate-100">
          <div className="text-[11px] font-bold text-slate-500">
            Делови за навигација (поради лимит на точки во Google Maps):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {batches.map((batch, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onNavigateBatch(idx)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-800 border border-slate-200 text-xs font-bold inline-flex items-center gap-1"
              >
                <Route className="w-3.5 h-3.5" />
                Дел {idx + 1} ({batch.length})
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
