import React, { useState, useMemo } from 'react';
import { PlusCircle, X } from 'lucide-react';
import type { StoreRecord } from '../types/store';
import { searchStoresWithBranches } from '../podruznici-i-sifri/podruzniciISifri';
import IzborPodruznicaLista from '../podruznici-i-sifri/IzborPodruznicaLista';

interface DodadiVoRutaProps {
  stores: StoreRecord[];
  existingStoreIds: string[];
  onAddStoreToRoute: (store: StoreRecord) => void;
}

export default function DodadiVoRuta({
  stores,
  existingStoreIds,
  onAddStoreToRoute,
}: DodadiVoRutaProps) {
  const [query, setQuery] = useState<string>('');

  const existingSet = useMemo(
    () => new Set(existingStoreIds.map((id) => String(id))),
    [existingStoreIds]
  );

  const searchInfo = useMemo(
    () => searchStoresWithBranches(stores, query, 25),
    [stores, query]
  );

  const handleSelect = (store: StoreRecord) => {
    onAddStoreToRoute(store);
    setQuery('');
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-extrabold text-slate-800 inline-flex items-center gap-1.5">
          <PlusCircle className="w-4 h-4 text-blue-600" />
          Додај дуќан или подружница во рута:
        </div>
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="p-1 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Исчисти"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Внеси шифра (на пр. Asstor) или име на дуќан..."
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
      />

      {query.trim() && (
        <div className="space-y-1.5">
          <IzborPodruznicaLista
            searchInfo={searchInfo}
            onSelectStore={handleSelect}
            actionLabel="Додај"
          />

          {searchInfo.matches.length > 0 && (
            <div className="text-[11px] text-slate-500">
              {searchInfo.matches.filter((m) => existingSet.has(String(m.id))).length >
                0 && 'Некои од прикажаните места се веќе во рутата.'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
