import React, { useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';

export const POSTPONE_REASONS = [
  'Нема нарачка',
  'Затворен дуќан',
  'Нема пари',
  'Да се посети утре',
  'Погрешна рута / локација',
];

interface StatusZavrsenoOdlozenoProps {
  currentStatus?: string;
  postponeReason?: string;
  onMarkCompleted: () => void;
  onMarkPostponed: (reason: string) => void;
}

export default function StatusZavrsenoOdlozeno({
  currentStatus,
  postponeReason = '',
  onMarkCompleted,
  onMarkPostponed,
}: StatusZavrsenoOdlozenoProps) {
  const [showReasons, setShowReasons] = useState<boolean>(false);
  const [selectedReason, setSelectedReason] = useState<string>(
    postponeReason || POSTPONE_REASONS[0]
  );

  const isCompleted = currentStatus === 'completed';
  const isPostponed = currentStatus === 'postponed';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setShowReasons(false);
            onMarkCompleted();
          }}
          className={`px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 border transition ${
            isCompleted
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          Завршено
        </button>

        <button
          type="button"
          onClick={() => setShowReasons((prev) => !prev)}
          className={`px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 border transition ${
            isPostponed
              ? 'bg-amber-600 text-white border-amber-600'
              : 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-200'
          }`}
        >
          <Clock className="w-4 h-4" />
          Одложено
        </button>
      </div>

      {showReasons && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 space-y-2">
          <div className="text-xs font-bold text-amber-950">
            Одбери причина за одложување:
          </div>

          <div className="flex flex-wrap gap-1.5">
            {POSTPONE_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setSelectedReason(r)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  selectedReason === r
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-800 border-slate-200 hover:bg-amber-100'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onMarkPostponed(selectedReason);
              setShowReasons(false);
            }}
            className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-extrabold"
          >
            Потврди одложено
          </button>
        </div>
      )}
    </div>
  );
}
