import {
  DEFAULT_ADMIN_PASSWORD,
  loadLocalAdminPassword,
  loadLocalUsers,
  persistLocalAdminPassword,
} from '../aplikacija/lokalnaMemorija';
import type { AppUser } from '../aplikacija/vidoviIRuti';
import { zemiKorisniciOdBaza } from '../baza/korisniciIDukani';
import { redVoAppUser } from '../baza/mapiranjeKorisniciIDukani';
import { zacuvajVoTabela, zemiOdTabela } from '../baza/supabaseBaranja';

export type UlogaKorisnik =
  | 'admin'
  | 'supervizor'
  | 'administracija'
  | 'vozac'
  | 'komercijalist'
  | 'magacin';

export interface SesijaKorisnik {
  id: string;
  korisnickoIme: string;
  uloga: UlogaKorisnik;
  ime?: string;
  firmaId: string;
}

export interface RezultatNajava {
  uspeh: boolean;
  sesija?: SesijaKorisnik;
  poraka?: string;
}

export interface RezultatOdNajava {
  uspeh: boolean;
  sesija?: SesijaKorisnik;
  poraka?: string;
  trebaAdminUpdateToken?: boolean;
}

interface RedKompanijaLozinka {
  id: string;
  admin_password?: string | null;
  required_update_token?: string | null;
}

const USERS_STORAGE_KEY = 'ag_sembol_users_v1';

export function normalizirajKorisnickoIme(vrednost: string): string {
  return vrednost.trim().toLowerCase();
}

export function normalizirajLozinka(vrednost: string): string {
  return vrednost.trim();
}

function zacuvajLokalniKorisnici(korisnici: AppUser[]): void {
  try {
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(korisnici));
  } catch {
    // игнорирај
  }
}

function mapirajAppUlogaVoSesijaUloga(
  uloga: AppUser['role']
): UlogaKorisnik {
  if (uloga === 'driver') return 'vozac';
  if (uloga === 'warehouse') return 'magacin';
  if (uloga === 'supervizor') return 'supervizor';
  if (uloga === 'administracija') return 'administracija';
  return 'komercijalist';
}

export async function zemiAktivnaAdminLozinka(
  firmaId = 'ag-sembol'
): Promise<string> {
  const lokalna = loadLocalAdminPassword();

  try {
    const korisnici = await zemiOdTabela<{
      id: string;
      username?: string | null;
      password?: string | null;
      role?: string | null;
    }>('app_users', {
      company_id: `eq.${firmaId}`,
      username: 'eq.admin',
    });

    const adminOdAppUsers = korisnici.find(
      (k) =>
        normalizirajKorisnickoIme(String(k.username || '')) === 'admin' &&
        normalizirajLozinka(String(k.password || '')).length > 0
    );

    if (adminOdAppUsers?.password) {
      const bazaLozinka = normalizirajLozinka(String(adminOdAppUsers.password));
      persistLocalAdminPassword(bazaLozinka);
      return bazaLozinka;
    }

    const kompanii = await zemiOdTabela<RedKompanijaLozinka>('companies', {
      id: `eq.${firmaId}`,
    });
    const bazaKompanijaLozinka = kompanii[0]?.admin_password
      ? normalizirajLozinka(String(kompanii[0].admin_password))
      : '';

    if (bazaKompanijaLozinka) {
      persistLocalAdminPassword(bazaKompanijaLozinka);
      return bazaKompanijaLozinka;
    }
  } catch {
    // ако нема мрежа или има грешка при читање, користи локална вредност
  }

  return lokalna || DEFAULT_ADMIN_PASSWORD;
}

export async function sinhronizirajKorisniciVoMemorija(
  firmaId = 'ag-sembol'
): Promise<AppUser[]> {
  const lokalni = loadLocalUsers().filter(
    (u) => normalizirajKorisnickoIme(u.username) !== 'admin'
  );

  try {
    const redovi = await zemiKorisniciOdBaza(firmaId);
    if (Array.isArray(redovi)) {
      const mapirani = redovi
        .filter((r) => normalizirajKorisnickoIme(r.username) !== 'admin')
        .map(redVoAppUser);
      zacuvajLokalniKorisnici(mapirani);
      return mapirani;
    }
  } catch {
    // користи локални корисници ако базата не е достапна
  }

  return lokalni;
}

export async function najaviKorisnik(
  korisnickoImeVnes: string,
  lozinkaVnes: string,
  firmaId = 'ag-sembol'
): Promise<RezultatNajava> {
  const korisnickoIme = normalizirajKorisnickoIme(korisnickoImeVnes);
  const lozinka = normalizirajLozinka(lozinkaVnes);

  if (!korisnickoIme) {
    return {
      uspeh: false,
      poraka: 'Внесете корисничко име.',
    };
  }

  if (!lozinka) {
    return {
      uspeh: false,
      poraka: 'Внесете лозинка.',
    };
  }

  if (korisnickoIme === 'admin') {
    const aktivnaAdminLozinka = await zemiAktivnaAdminLozinka(firmaId);
    if (lozinka === aktivnaAdminLozinka) {
      return {
        uspeh: true,
        sesija: {
          id: `admin-${firmaId}`,
          korisnickoIme: 'admin',
          uloga: 'admin',
          ime: 'Администратор',
          firmaId,
        },
      };
    }

    return {
      uspeh: false,
      poraka: 'Погрешно корисничко име или лозинка.',
    };
  }

  const tekovniKorisnici = loadLocalUsers().filter(
    (u) => normalizirajKorisnickoIme(u.username) !== 'admin'
  );
  const lokalnoPogoduvanje = tekovniKorisnici.find(
    (k) =>
      normalizirajKorisnickoIme(k.username) === korisnickoIme &&
      normalizirajLozinka(k.password) === lozinka
  );

  if (lokalnoPogoduvanje) {
    return {
      uspeh: true,
      sesija: {
        id: lokalnoPogoduvanje.id,
        korisnickoIme: lokalnoPogoduvanje.username,
        uloga: mapirajAppUlogaVoSesijaUloga(lokalnoPogoduvanje.role),
        ime: lokalnoPogoduvanje.name,
        firmaId,
      },
    };
  }

  const osvezeniKorisnici = await sinhronizirajKorisniciVoMemorija(firmaId);
  const bazaPogoduvanje = osvezeniKorisnici.find(
    (k) =>
      normalizirajKorisnickoIme(k.username) === korisnickoIme &&
      normalizirajLozinka(k.password) === lozinka
  );

  if (bazaPogoduvanje) {
    return {
      uspeh: true,
      sesija: {
        id: bazaPogoduvanje.id,
        korisnickoIme: bazaPogoduvanje.username,
        uloga: mapirajAppUlogaVoSesijaUloga(bazaPogoduvanje.role),
        ime: bazaPogoduvanje.name,
        firmaId,
      },
    };
  }

  return {
    uspeh: false,
    poraka: 'Погрешно корисничко име или лозинка.',
  };
}

export async function izvrsiNajava(
  korisnickoImeVnes: string,
  lozinkaVnes: string,
  firmaId = 'ag-sembol'
): Promise<RezultatOdNajava> {
  return najaviKorisnik(korisnickoImeVnes, lozinkaVnes, firmaId);
}

export async function ispratiBaranjeZaResetLozinka(
  korisnickoImeVnes: string,
  firmaId = 'ag-sembol'
): Promise<{ uspeh: boolean; poraka: string }> {
  const korisnickoIme = normalizirajKorisnickoIme(korisnickoImeVnes);
  if (!korisnickoIme) {
    return {
      uspeh: false,
      poraka: 'Внесете корисничко име.',
    };
  }

  try {
    await zacuvajVoTabela('activity_logs', [
      {
        id: `reset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        company_id: firmaId,
        username: korisnickoIme,
        role: 'user',
        status: 'Барање за ресетирање лозинка',
      },
    ]);
  } catch {
    // игнорирај ако не успее запис
  }

  return {
    uspeh: true,
    poraka: 'Барањето за ресетирање лозинка е испратено до администраторот.',
  };
}

export async function potvrdiAdminUpdateToken(
  token: string,
  firmaId = 'ag-sembol'
): Promise<{ uspeh: boolean; poraka?: string }> {
  const cistToken = token.trim();
  if (!cistToken) {
    return {
      uspeh: false,
      poraka: 'Внесете код за потврда.',
    };
  }

  try {
    const kompanii = await zemiOdTabela<RedKompanijaLozinka>('companies', {
      id: `eq.${firmaId}`,
    });
    const ocekuvan = String(kompanii[0]?.required_update_token || '').trim();
    if (!ocekuvan || ocekuvan === cistToken) {
      return { uspeh: true };
    }
    return {
      uspeh: false,
      poraka: 'Погрешен токен за ажурирање.',
    };
  } catch {
    return { uspeh: true };
  }
}
