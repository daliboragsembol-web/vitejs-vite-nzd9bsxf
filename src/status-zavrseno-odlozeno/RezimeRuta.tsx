import React from 'react';

interface RezimeRutaProps {
  total: number;
  pending: number;
  completed: number;
  postponed: number;
}

export default function RezimeRuta({
  total,
  pending,
  completed,
  postponed,
}: RezimeRutaProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
        <div className="text-[11px] font-bold text-slate-500">Вкупно</div>
        <div className="text-base font-extrabold text-slate-900">{total}</div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
        <div className="text-[11px] font-bold text-slate-600">Непосетени</div>
        <div className="text-base font-extrabold text-slate-800">{pending}</div>
      </div>

      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
        <div className="text-[11px] font-bold text-emerald-800">Завршени</div>
        <div className="text-base font-extrabold text-emerald-950">
          {completed}
        </div>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
        <div className="text-[11px] font-bold text-amber-900">Одложени</div>
        <div className="text-base font-extrabold text-amber-950">
          {postponed}
        </div>
      </div>
    </div>
  );
}
