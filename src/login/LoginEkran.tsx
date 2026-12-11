import React, { useEffect, useState } from 'react';
import {
  ispratiBaranjeZaResetLozinka,
  izvrsiNajava,
  potvrdiAdminUpdateToken,
  RezultatOdNajava,
  SesijaKorisnik,
} from './loginUpravuvac';

interface LoginEkranProps {
  priUspesnaNajava: (korisnik: SesijaKorisnik) => void;
}

const MAKS_POGRESNI_OBIDI = 10;
const PAUZA_SEKUNDI = 60;

export const LoginEkran: React.FC<LoginEkranProps> = ({
  priUspesnaNajava,
}) => {
  const [korisnickoIme, setKorisnickoIme] = useState('');
  const [lozinka, setLozinka] = useState('');
  const [poraka, setPoraka] = useState('');
  const [vcituva, setVcituva] = useState(false);
  const [pokaziReset, setPokaziReset] = useState(false);
  const [rezultat, setRezultat] = useState<RezultatOdNajava | null>(null);

  const [pogresniObidi, setPogresniObidi] = useState<Record<string, number>>(
    {}
  );
  const [blokiranDo, setBlokiranDo] = useState<Record<string, number>>({});
  const [preostanatiSekundi, setPreostanatiSekundi] = useState(0);

  const normalizirajKorisnik = (ime: string) =>
    ime.trim().toLowerCase() || '__anonimen__';

  useEffect(() => {
    const interval = setInterval(() => {
      const kluc = normalizirajKorisnik(korisnickoIme);
      const istekuva = blokiranDo[kluc] || 0;
      const ostana = Math.max(0, Math.ceil((istekuva - Date.now()) / 1000));
      setPreostanatiSekundi(ostana);
    }, 500);

    return () => clearInterval(interval);
  }, [korisnickoIme, blokiranDo]);

  const eBlokiran = preostanatiSekundi > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (eBlokiran) {
      setPoraka(
        `Премногу погрешни обиди. Почекај уште ${preostanatiSekundi} секунди.`
      );
      return;
    }

    const kluc = normalizirajKorisnik(korisnickoIme);
    setVcituva(true);
    setPoraka('');

    const ishod = await izvrsiNajava(korisnickoIme, lozinka);
    setRezultat(ishod);
    setVcituva(false);

    if (ishod.uspesno && ishod.korisnik) {
      setPogresniObidi((prev) => ({ ...prev, [kluc]: 0 }));
      setBlokiranDo((prev) => {
        const kopija = { ...prev };
        delete kopija[kluc];
        return kopija;
      });
      setPoraka(ishod.poraka);

      if (ishod.korisnik.uloga !== 'admin' || !ishod.adminUpdate?.imaNovUpdate) {
        priUspesnaNajava(ishod.korisnik);
      }
      return;
    }

    const novBroj = (pogresniObidi[kluc] || 0) + 1;
    if (novBroj >= MAKS_POGRESNI_OBIDI) {
      const krajNaPauza = Date.now() + PAUZA_SEKUNDI * 1000;
      setPogresniObidi((prev) => ({ ...prev, [kluc]: 0 }));
      setBlokiranDo((prev) => ({ ...prev, [kluc]: krajNaPauza }));
      setPreostanatiSekundi(PAUZA_SEKUNDI);
      setPoraka(
        `Направени се ${MAKS_POGRESNI_OBIDI} погрешни обиди. Пауза од ${PAUZA_SEKUNDI} секунди.`
      );
      return;
    }

    setPogresniObidi((prev) => ({ ...prev, [kluc]: novBroj }));
    setPoraka(
      `${ishod.poraka} (Погрешни обиди: ${novBroj}/${MAKS_POGRESNI_OBIDI})`
    );
  };

  const handleBaranjeReset = async () => {
    if (!korisnickoIme.trim()) {
      setPoraka(
        'Внеси корисничко име за да испратиш барање за заборавена лозинка.'
      );
      return;
    }
    setVcituva(true);
    await ispratiBaranjeZaResetLozinka(korisnickoIme);
    setVcituva(false);
    setPokaziReset(false);
    setPoraka(
      'Барањето за ресетирање на лозинка е испратено до администраторот.'
    );
  };

  const handlePotvrdiUpdate = () => {
    if (!rezultat?.korisnik || !rezultat.adminUpdate?.potrebenToken) return;
    potvrdiAdminUpdateToken(
      rezultat.korisnik.firmaId,
      rezultat.adminUpdate.potrebenToken
    );
    priUspesnaNajava(rezultat.korisnik);
  };

  return (
    <div className="max-w-sm mx-auto mt-10 p-6 bg-white rounded-xl shadow border space-y-4">
      <h2 className="text-xl font-bold text-center">Аг Сембол</h2>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-sm font-medium mb-1">
            Корисничко име
          </label>
          <input
            type="text"
            value={korisnickoIme}
            onChange={(e) => setKorisnickoIme(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg"
            placeholder="Кирилица или латиница"
            disabled={vcituva || eBlokiran}
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Лозинка</label>
          <input
            type="password"
            value={lozinka}
            onChange={(e) => setLozinka(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg"
            placeholder="Внеси лозинка"
            disabled={vcituva || eBlokiran}
          />
        </div>

        <button
          type="submit"
          disabled={vcituva || eBlokiran}
          className="w-full py-2 px-4 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50"
        >
          {eBlokiran
            ? `Пауза (${preostanatiSekundi}s)`
            : vcituva
              ? 'Се проверува...'
              : 'Најави се'}
        </button>
      </form>

      <div className="flex justify-between items-center text-sm">
        <button
          type="button"
          onClick={() => setPokaziReset((prev) => !prev)}
          className="text-blue-600 underline"
        >
          Заборавив лозинка
        </button>
      </div>

      {pokaziReset && (
        <div className="p-3 bg-gray-50 border rounded-lg space-y-2 text-sm">
          <p>
            Ќе се испрати известување до администраторот за корисникот:{' '}
            <strong>{korisnickoIme || '(невнесено)'}</strong>
          </p>
          <button
            type="button"
            onClick={handleBaranjeReset}
            disabled={vcituva}
            className="w-full py-1.5 px-3 bg-amber-600 text-white rounded font-medium"
          >
            Испрати барање до админ
          </button>
        </div>
      )}

      {rezultat?.uspesno &&
        rezultat.korisnik?.uloga === 'admin' &&
        rezultat.adminUpdate?.imaNovUpdate && (
          <div className="p-3 bg-yellow-50 border border-yellow-300 rounded-lg space-y-2 text-sm">
            <p className="font-semibold">{rezultat.adminUpdate.poraka}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handlePotvrdiUpdate}
                className="py-1.5 px-3 bg-green-600 text-white rounded font-medium"
              >
                Потврди update и продолжи
              </button>
              <button
                type="button"
                onClick={() => priUspesnaNajava(rezultat.korisnik!)}
                className="py-1.5 px-3 bg-gray-200 text-gray-800 rounded"
              >
                Продолжи без потврда
              </button>
            </div>
          </div>
        )}

      {poraka && (
        <p className="text-sm text-center text-gray-700 bg-gray-100 p-2 rounded">
          {poraka}
        </p>
      )}
    </div>
  );
};
