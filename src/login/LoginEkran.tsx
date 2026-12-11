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

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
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

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [pokaziUpatstvoEkran, setPokaziUpatstvoEkran] = useState(false);
  const [eInstalirano, setEInstalirano] = useState(false);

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

  useEffect(() => {
    const eStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean })
        .standalone === true;

    if (eStandalone) {
      setEInstalirano(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setEInstalirano(true);
      setInstallPrompt(null);
      setPokaziUpatstvoEkran(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const eBlokiran = preostanatiSekundi > 0;

  const ua = navigator.userAgent.toLowerCase();
  const eIos = /iphone|ipad|ipod/.test(ua);
  const eAndroid = /android/.test(ua);

  const handleDodadiNaEkran = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const izbor = await installPrompt.userChoice;
      if (izbor.outcome === 'accepted') {
        setInstallPrompt(null);
        setPokaziUpatstvoEkran(false);
      }
      return;
    }

    setPokaziUpatstvoEkran((prev) => !prev);
  };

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

      if (
        ishod.korisnik.uloga !== 'admin' ||
        !ishod.adminUpdate?.imaNovUpdate
      ) {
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
    <div className="max-w-sm mx-auto mt-10 p-6 bg-white text-slate-900 rounded-xl shadow border border-slate-200 space-y-4">
      <h2 className="text-xl font-bold text-center text-slate-900">
        Аг Сембол
      </h2>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1">
            Корисничко име
          </label>
          <input
            type="text"
            value={korisnickoIme}
            onChange={(e) => setKorisnickoIme(e.target.value)}
            className="w-full px-3 py-2 bg-white text-slate-900 placeholder:text-slate-400 caret-blue-600 border border-slate-300 rounded-lg"
            placeholder="Кирилица или латиница"
            disabled={vcituva || eBlokiran}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1">
            Лозинка
          </label>
          <input
            type="password"
            value={lozinka}
            onChange={(e) => setLozinka(e.target.value)}
            className="w-full px-3 py-2 bg-white text-slate-900 placeholder:text-slate-400 caret-blue-600 border border-slate-300 rounded-lg"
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

      {!eInstalirano && (
        <div className="pt-1 space-y-2">
          <button
            type="button"
            onClick={handleDodadiNaEkran}
            className="w-full py-2.5 px-4 bg-slate-800 text-white rounded-lg text-sm font-medium"
          >
            Стави икона на екран
          </button>

          {pokaziUpatstvoEkran && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1.5">
              {eIos ? (
                <>
                  <p className="font-semibold text-slate-900">
                    За iPhone / iPad:
                  </p>
                  <p>
                    1. Кликни на копчето за споделување (Share) во прелистувачот.
                  </p>
                  <p>
                    2. Избери <strong>Add to Home Screen</strong> и потврди со{' '}
                    <strong>Add</strong>.
                  </p>
                </>
              ) : eAndroid ? (
                <>
                  <p className="font-semibold text-slate-900">
                    За Android телефон (вклучувајќи постари модели):
                  </p>
                  <p>
                    1. Отвори ја страницата во обичен (не приватен) таб во
                    Chrome или Brave.
                  </p>
                  <p>
                    2. Кликни на менито (три точки) и одбери{' '}
                    <strong>Add to Home screen</strong> /{' '}
                    <strong>Install app</strong>.
                  </p>
                  <p>
                    3. Ако иконата не се појави на MIUI/Xiaomi, во{' '}
                    <strong>Settings → Apps → прелистувачот → Other permissions</strong>{' '}
                    дозволи <strong>Home screen shortcuts</strong>.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-slate-900">
                    За користење на телефон или компјутер:
                  </p>
                  <p>
                    Отвори го линкот во Chrome, Edge или Brave во обичен прозорец и
                    избери инсталација / додавање на почетен екран.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {pokaziReset && (
        <div className="p-3 bg-gray-50 border border-slate-200 rounded-lg space-y-2 text-sm text-slate-800">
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
          <div className="p-3 bg-yellow-50 border border-yellow-300 rounded-lg space-y-2 text-sm text-slate-900">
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
        <p className="text-sm text-center text-slate-800 bg-slate-100 p-2 rounded">
          {poraka}
        </p>
      )}
    </div>
  );
};
