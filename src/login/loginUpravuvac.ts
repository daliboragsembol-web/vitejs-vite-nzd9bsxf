import {
  DEFAULT_ADMIN_PASSWORD,
  getLocalUpdateToken,
  loadLocalAdminPassword,
  loadLocalUsers,
  persistLocalAdminPassword,
  setLocalUpdateToken,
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

export interface AdminUpdateIzvestuvanje {
  imaNovUpdate: boolean;
  potrebenToken: string;
  poraka: string;
}

export interface RezultatOdNajava {
  uspesno: boolean;
  korisnik?: SesijaKorisnik;
  poraka: string;
  adminUpdate?: AdminUpdateIzvestuvanje;
}

interface RedKompanijaPodatoci {
  id: string;
  admin_password?: string | null;
  required_update_token?: string | null;
}

const USERS_STORAGE_KEY = 'ag_sembol_users_v1';
const MREZEN_TIMEOUT_MS = 6000;

function soTimeout<T>(vetuvanje: Promise<T>, ms = MREZEN_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const tajmer = setTimeout(() => {
      reject(new Error('Истече времето за проверка'));
    }, ms);

    vetuvanje
      .then((vrednost) => {
        clearTimeout(tajmer);
        resolve(vrednost);
      })
      .catch((greska) => {
        clearTimeout(tajmer);
        reject(greska);
      });
  });
}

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
    const korisnici = await soTimeout(
      zemiOdTabela<{
        id: string;
        username?: string | null;
        password?: string | null;
        role?: string | null;
      }>('app_users', {
        company_id: `eq.${firmaId}`,
        username: 'eq.admin',
      })
    );

    const adminOdAppUsers = Array.isArray(korisnici)
      ? korisnici.find(
          (k) =>
            normalizirajKorisnickoIme(String(k.username || '')) === 'admin' &&
            normalizirajLozinka(String(k.password || '')).length > 0
        )
      : undefined;

    if (adminOdAppUsers?.password) {
      const bazaLozinka = normalizirajLozinka(String(adminOdAppUsers.password));
      persistLocalAdminPassword(bazaLozinka);
      return bazaLozinka;
    }

    const kompanii = await soTimeout(
      zemiOdTabela<RedKompanijaPodatoci>('companies', {
        id: `eq.${firmaId}`,
      })
    );
    const bazaKompanijaLozinka = kompanii?.[0]?.admin_password
      ? normalizirajLozinka(String(kompanii[0].admin_password))
      : '';

    if (bazaKompanijaLozinka) {
      persistLocalAdminPassword(bazaKompanijaLozinka);
      return bazaKompanijaLozinka;
    }
  } catch {
    // ако нема мрежа или истече времето, користи локална вредност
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
    const redovi = await soTimeout(zemiKorisniciOdBaza(firmaId));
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

async function proveriAdminUpdate(
  firmaId: string
): Promise<AdminUpdateIzvestuvanje | undefined> {
  try {
    const kompanii = await soTimeout(
      zemiOdTabela<RedKompanijaPodatoci>('companies', {
        id: `eq.${firmaId}`,
      }),
      3500
    );
    const token = String(kompanii?.[0]?.required_update_token || '').trim();
    const lokalenToken = getLocalUpdateToken().trim();
    if (token && token !== lokalenToken) {
      return {
        imaNovUpdate: true,
        potrebenToken: token,
        poraka: 'Достапно е ново ажурирање за администратор.',
      };
    }
  } catch {
    // игнорирај ако проверката за update трае предолго
  }
  return undefined;
}

export async function izvrsiNajava(
  korisnickoImeVnes: string,
  lozinkaVnes: string,
  firmaId = 'ag-sembol'
): Promise<RezultatOdNajava> {
  const korisnickoIme = normalizirajKorisnickoIme(korisnickoImeVnes);
  const lozinka = normalizirajLozinka(lozinkaVnes);

  if (!korisnickoIme) {
    return {
      uspesno: false,
      poraka: 'Внесете корисничко име.',
    };
  }

  if (!lozinka) {
    return {
      uspesno: false,
      poraka: 'Внесете лозинка.',
    };
  }

  try {
    if (korisnickoIme === 'admin') {
      const aktivnaAdminLozinka = await zemiAktivnaAdminLozinka(firmaId);
      const lokalnaAdminLozinka =
        loadLocalAdminPassword() || DEFAULT_ADMIN_PASSWORD;

      if (lozinka === aktivnaAdminLozinka || lozinka === lokalnaAdminLozinka) {
        if (lozinka === aktivnaAdminLozinka) {
          persistLocalAdminPassword(aktivnaAdminLozinka);
        }
        const adminUpdate = await proveriAdminUpdate(firmaId);
        return {
          uspesno: true,
          korisnik: {
            id: `admin-${firmaId}`,
            korisnickoIme: 'admin',
            uloga: 'admin',
            ime: 'Администратор',
            firmaId,
          },
          poraka: 'Успешна најава како администратор.',
          adminUpdate,
        };
      }

      return {
        uspesno: false,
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
        uspesno: true,
        korisnik: {
          id: lokalnoPogoduvanje.id,
          korisnickoIme: lokalnoPogoduvanje.username,
          uloga: mapirajAppUlogaVoSesijaUloga(lokalnoPogoduvanje.role),
          ime: lokalnoPogoduvanje.name,
          firmaId,
        },
        poraka: 'Успешна најава.',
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
        uspesno: true,
        korisnik: {
          id: bazaPogoduvanje.id,
          korisnickoIme: bazaPogoduvanje.username,
          uloga: mapirajAppUlogaVoSesijaUloga(bazaPogoduvanje.role),
          ime: bazaPogoduvanje.name,
          firmaId,
        },
        poraka: 'Успешна најава.',
      };
    }

    return {
      uspesno: false,
      poraka: 'Погрешно корисничко име или лозинка.',
    };
  } catch {
    return {
      uspesno: false,
      poraka: 'Проблем со врската — обиди се повторно.',
    };
  }
}

export async function ispratiBaranjeZaResetLozinka(
  korisnickoImeVnes: string,
  firmaId = 'ag-sembol'
): Promise<{ uspesno: boolean; poraka: string }> {
  const korisnickoIme = normalizirajKorisnickoIme(korisnickoImeVnes);
  if (!korisnickoIme) {
    return {
      uspesno: false,
      poraka: 'Внесете корисничко име.',
    };
  }

  try {
    await soTimeout(
      zacuvajVoTabela('activity_logs', [
        {
          id: `reset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          company_id: firmaId,
          username: korisnickoIme,
          role: 'user',
          status: 'Барање за ресетирање лозинка',
        },
      ]),
      4000
    );
  } catch {
    // игнорирај ако не успее запис
  }

  return {
    uspesno: true,
    poraka: 'Барањето за ресетирање лозинка е испратено до администраторот.',
  };
}

export function potvrdiAdminUpdateToken(
  _firmaId: string,
  token: string
): void {
  const cistToken = String(token || '').trim();
  if (cistToken) {
    setLocalUpdateToken(cistToken);
  }
}
