import React, { useState } from 'react';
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

export const LoginEkran: React.FC<LoginEkranProps> = ({
  priUspesnaNajava,
}) => {
  const [korisnickoIme, setKorisnickoIme] = useState('');
  const [lozinka, setLozinka] = useState('');
  const [poraka, setPoraka] = useState('');
  const [vcituva, setVcituva] = useState(false);
  const [pokaziReset, setPokaziReset] = useState(false);
  const [rezultat, setRezultat] = useState<RezultatOdNajava | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVcituva(true);
    setPoraka('');

    const ishod = await izvrsiNajava(korisnickoIme, lozinka);
    setRezultat(ishod);
    setPoraka(ishod.poraka);
    setVcituva(false);

    if (ishod.uspesno && ishod.korisnik) {
      if (ishod.korisnik.uloga !== 'admin' || !ishod.adminUpdate?.imaNovUpdate) {
        priUspesnaNajava(ishod.korisnik);
      }
    }
  };

  const handleBaranjeReset = async () => {
    if (!korisnickoIme.trim()) {
      setPoraka('Внеси корисничко име за да испратиш барање за заборавена лозинка.');
      return;
    }
    setVcituva(true);
    await ispratiBaranjeZaResetLozinka(korisnickoIme);
    setVcituva(false);
    setPokaziReset(false);
    setPoraka('Барањето за ресетирање на лозинка е испратено до администраторот.');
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
      <h2 className="text-xl font-bold text-center">Најава во системот</h2>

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
            disabled={vcituva}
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
            disabled={vcituva}
          />
        </div>

        <button
          type="submit"
          disabled={vcituva}
          className="w-full py-2 px-4 bg-blue-600 text-white rounded-lg font-medium disabled:opacity-50"
        >
          {vcituva ? 'Се проверува...' : 'Најави се'}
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
