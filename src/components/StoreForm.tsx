import React, { useState } from 'react';
import { Plus, MapPin } from 'lucide-react';

export interface NewStoreInput {
  commercialist: string;
  day: string;
  route: string;
  code: string;
  name: string;
  phone: string;
  location: string;
  adminNote: string;
}

interface StoreFormProps {
  onAddStore: (store: NewStoreInput) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export default function StoreForm({ onAddStore, onNotify }: StoreFormProps) {
  const [commercialist, setCommercialist] = useState('');
  const [day, setDay] = useState('Понеделник');
  const [route, setRoute] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [adminNote, setAdminNote] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (
      !commercialist.trim() &&
      !code.trim() &&
      !name.trim() &&
      !location.trim()
    ) {
      onNotify('error', 'Внеси барем комерцијалист, шифра, име или локација.');
      return;
    }

    onAddStore({
      commercialist: commercialist.trim(),
      day,
      route: route.trim() || commercialist.trim() || day || 'Општа рута',
      code: code.trim(),
      name: name.trim(),
      phone: phone.trim(),
      location: location.trim(),
      adminNote: adminNote.trim(),
    });

    setCode('');
    setName('');
    setPhone('');
    setLocation('');
    setAdminNote('');
    onNotify('success', 'Дуќанот е додаден во базата.');
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4"
    >
      <h3 className="text-base font-bold flex items-center gap-2">
        <Plus className="w-4 h-4 text-blue-600" />
        Нов дуќан во рута
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Комерцијалист
          </label>
          <input
            type="text"
            value={commercialist}
            onChange={(e) => setCommercialist(e.target.value)}
            placeholder="На пр. Тања"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Ден
          </label>
          <select
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="Понеделник">Понеделник</option>
            <option value="Вторник">Вторник</option>
            <option value="Среда">Среда</option>
            <option value="Четврток">Четврток</option>
            <option value="Петок">Петок</option>
            <option value="Сабота">Сабота</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Рута
          </label>
          <input
            type="text"
            value={route}
            onChange={(e) => setRoute(e.target.value)}
            placeholder="На пр. Куманово / Понеделник 1"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Шифра на дуќан
          </label>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="На пр. 2373"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Име на дуќан
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="На пр. Роберт Дац 3"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Телефон
          </label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="070..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-rose-500" />
            Локација / Координати / Линк
          </label>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Google Maps линк, координати или адреса"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-600 mb-1">
          Забелешка
        </label>
        <input
          type="text"
          value={adminNote}
          onChange={(e) => setAdminNote(e.target.value)}
          placeholder="Работно време, кредитен лимит, напомена..."
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <button
        type="submit"
        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold"
      >
        Зачувај дуќан
      </button>
    </form>
  );
}
