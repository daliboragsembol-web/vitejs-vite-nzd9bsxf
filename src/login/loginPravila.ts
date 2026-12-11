import { ispratiIliZacuvajOffline } from '../offline/offlineSinhronizacija';

const KLUC_GRESKI = 'ag_sembol_login_greski_v1';

interface SostojbaGreski {
  brojGreski: number;
  blokiranoDo: number;
}

const LAT_KON_KIR: Record<string, string> = {
  a: 'а',
  b: 'б',
  v: 'в',
  g: 'г',
  d: 'д',
  e: 'е',
  z: 'з',
  i: 'и',
  j: 'ј',
  k: 'к',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о',
  p: 'п',
  r: 'р',
  s: 'с',
  t: 'т',
  u: 'у',
  f: 'ф',
  h: 'х',
  c: 'ц',
  q: 'ќ',
  w: 'ш',
  x: 'џ',
  y: 'ѕ',
};

const KIR_KON_LAT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ѓ: 'gj',
  е: 'e',
  ж: 'zh',
  з: 'z',
  ѕ: 'dz',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ќ: 'kj',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'ch',
  џ: 'dj',
  ш: 'sh',
};

function voKirilica(tekst: string): string {
  return tekst
    .toLowerCase()
    .split('')
    .map((znak) => LAT_KON_KIR[znak] ?? znak)
    .join('');
}

function voLatinica(tekst: string): string {
  return tekst
    .toLowerCase()
    .split('')
    .map((znak) => KIR_KON_LAT[znak] ?? znak)
    .join('');
}

export function seSovpagjaKorisnickoIme(vneseno: string, zapisano: string): boolean {
  const a = vneseno.trim().toLowerCase();
  const b = zapisano.trim().toLowerCase();
  if (!a || !b) return false;

  const varijantiA = new Set([a, voKirilica(a), voLatinica(a)]);
  const varijantiB = new Set([b, voKirilica(b), voLatinica(b)]);

  for (const v of varijantiA) {
    if (varijantiB.has(v)) return true;
  }
  return false;
}

export function presmetajPauzaMinuti(brojGreski: number): number {
  if (brojGreski < 5) return 0;
  if (brojGreski < 10) return 1;
  if (brojGreski < 15) return 10;
  if (brojGreski === 15) return 100;

  const dopolnitelniNivoa = Math.floor((brojGreski - 15) / 5);
  return 100 * Math.pow(2, dopolnitelniNivoa);
}

export function proveriBlokadaZaLogin(korisnickoIme: string): {
  blokirano: boolean;
  preostanatiSekundi: number;
  brojGreski: number;
} {
  const kluc = `${KLUC_GRESKI}_${korisnickoIme.trim().toLowerCase()}`;
  try {
    const raw = localStorage.getItem(kluc);
    if (!raw) return { blokirano: false, preostanatiSekundi: 0, brojGreski: 0 };
    const podatok = JSON.parse(raw) as SostojbaGreski;
    const sega = Date.now();
    if (podatok.blokiranoDo > sega) {
      return {
        blokirano: true,
        preostanatiSekundi: Math.ceil((podatok.blokiranoDo - sega) / 1000),
        brojGreski: podatok.brojGreski,
      };
    }
    return {
      blokirano: false,
      preostanatiSekundi: 0,
      brojGreski: podatok.brojGreski || 0,
    };
  } catch {
    return { blokirano: false, preostanatiSekundi: 0, brojGreski: 0 };
  }
}

export function zapisiGresenObid(korisnickoIme: string): {
  brojGreski: number;
  pauzaMinuti: number;
} {
  const kluc = `${KLUC_GRESKI}_${korisnickoIme.trim().toLowerCase()}`;
  const tekovno = proveriBlokadaZaLogin(korisnickoIme);
  const novBroj = tekovno.brojGreski + 1;
  const pauzaMinuti = presmetajPauzaMinuti(novBroj);
  const blokiranoDo = pauzaMinuti > 0 ? Date.now() + pauzaMinuti * 60 * 1000 : 0;

  const novaSostojba: SostojbaGreski = {
    brojGreski: novBroj,
    blokiranoDo,
  };
  localStorage.setItem(kluc, JSON.stringify(novaSostojba));

  return { brojGreski: novBroj, pauzaMinuti };
}

export function resetirajGresniObidi(korisnickoIme: string): void {
  const kluc = `${KLUC_GRESKI}_${korisnickoIme.trim().toLowerCase()}`;
  localStorage.removeItem(kluc);
}

export async function ispratiBaranjeZaResetLozinka(
  korisnickoIme: string,
  firmaId = 'ag-sembol',
  poraka = 'Барање за ресетирање на заборавена лозинка'
): Promise<void> {
  const cistoIme = korisnickoIme.trim();
  if (!cistoIme) return;

  await ispratiIliZacuvajOffline('activity_logs', [
    {
      id: `reset-pass-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      company_id: firmaId,
      date_key: new Date().toISOString().slice(0, 10),
      username: cistoIme,
      role: 'korisnik',
      store_name: 'ЗАБОРАВЕНА ЛОЗИНКА',
      status: 'baranje_reset_lozinka',
      button_outcome: 'reset_password_request',
      reason_label: poraka,
      private_admin_note: `Корисникот "${cistoIme}" бара ресетирање на заборавена лозинка.`,
    },
  ]);
}
