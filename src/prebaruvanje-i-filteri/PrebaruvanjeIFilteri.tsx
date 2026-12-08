import React from 'react';
import { Search, X } from 'lucide-react';

export type StopStatusFilter = 'all' | 'pending' | 'completed' | 'postponed';

interface PrebaruvanjeIFilteriProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  statusFilter: StopStatusFilter;
  onStatusFilterChange: (filter: StopStatusFilter) => void;
  counts: {
    all: number;
    pending: number;
    completed: number;
    postponed: number;
  };
  placeholder?: string;
}

export default function PrebaruvanjeIFilteri({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  counts,
  placeholder = 'Барај по име, шифра или адреса...',
}: PrebaruvanjeIFilteriProps) {
  const filterButtons: Array<{
    key: StopStatusFilter;
    label: string;
    count: number;
  }> = [
    { key: 'all', label: 'Сите', count: counts.all },
    { key: 'pending', label: 'Непосетени', count: counts.pending },
    { key: 'completed', label: 'Завршени', count: counts.completed },
    { key: 'postponed', label: 'Одложени', count: counts.postponed },
  ];

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-9 py-2 text-sm focus:outline-none focus:border-blue-500"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 absolute right-2 top-1/2 -translate-y-1/2"
            aria-label="Исчисти пребарување"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {filterButtons.map((btn) => {
          const active = statusFilter === btn.key;
          return (
            <button
              key={btn.key}
              type="button"
              onClick={() => onStatusFilterChange(btn.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                active
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {btn.label} ({btn.count})
            </button>
          );
        })}
      </div>
    </div>
  );
}
