import React, { useState, useEffect } from 'react';
import { Phone, KeyRound, Save } from 'lucide-react';
import type { StoreRecord } from '../types/store';

interface DodadiTelefonISifraProps {
  store: StoreRecord;
  onSavePhoneAndCode: (
    storeId: string,
    phone: string,
    code: string
  ) => Promise<void> | void;
}

export default function DodadiTelefonISifra({
  store,
  onSavePhoneAndCode,
}: DodadiTelefonISifraProps) {
  const st: any = store;
  const [phoneInput, setPhoneInput] = useState<string>(
    String(st?.phone || st?.tel || '').trim()
  );
  const [codeInput, setCodeInput] = useState<string>(
    String(st?.code || '').trim()
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    setPhoneInput(String((store as any)?.phone || (store as any)?.tel || '').trim());
    setCodeInput(String((store as any)?.code || '').trim());
  }, [store?.id, (store as any)?.phone, (store as any)?.tel, (store as any)?.code]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSavePhoneAndCode(store.id, phoneInput.trim(), codeInput.trim());
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
      <div className="text-xs font-extrabold text-slate-700">
        Додај или ажурирај телефон и шифра:
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[11px] font-bold text-slate-600 inline-flex items-center gap-1 mb-1">
            <Phone className="w-3.5 h-3.5" />
            Телефон
          </span>
          <input
            type="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="На пр. 070123456"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-blue-500"
          />
        </label>

        <label className="block">
          <span className="text-[11px] font-bold text-slate-600 inline-flex items-center gap-1 mb-1">
            <KeyRound className="w-3.5 h-3.5" />
            Шифра
          </span>
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="На пр. 4444"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-blue-500"
          />
        </label>
      </div>

      <button
        type="button"
        disabled={isSaving}
        onClick={handleSave}
        className="w-full sm:w-auto px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
      >
        <Save className="w-3.5 h-3.5" />
        {isSaving ? 'Се зачувува...' : 'Зачувај телефон и шифра'}
      </button>
    </div>
  );
}
