import type { AppUser } from '../App';
import type { StoreRecord } from '../types/store';
import { ispratiIliZacuvajOffline } from '../offline/offlineSinhronizacija';
import {
  zemiDukaniOdBaza,
  zemiKorisniciOdBaza,
} from './korisniciIDukani';
import {
  appUserVoRed,
  redVoAppUser,
  redVoStoreRecord,
  storeRecordVoRed,
} from './mapiranjeKorisniciIDukani';

export async function povleciKorisniciIDukaniOdSupabase(
  firmaId = 'ag-sembol'
): Promise<{
  korisnici: AppUser[] | null;
  dukani: StoreRecord[] | null;
}> {
  try {
    const [redoviKorisnici, redoviDukani] = await Promise.all([
      zemiKorisniciOdBaza(firmaId),
      zemiDukaniOdBaza(firmaId),
    ]);

    return {
      korisnici: Array.isArray(redoviKorisnici)
        ? redoviKorisnici.map(redVoAppUser)
        : null,
      dukani: Array.isArray(redoviDukani)
        ? redoviDukani.map(redVoStoreRecord)
        : null,
    };
  } catch {
    return {
      korisnici: null,
      dukani: null,
    };
  }
}

export async function zacuvajSiteDukaniVoSupabase(
  dukani: StoreRecord[],
  firmaId = 'ag-sembol'
): Promise<void> {
  if (!dukani.length) return;
  const redovi = dukani.map(
    (d) => storeRecordVoRed(d, firmaId) as unknown as Record<string, unknown>
  );
  await ispratiIliZacuvajOffline('stores', redovi);
}

export async function zacuvajSiteKorisniciVoSupabase(
  korisnici: AppUser[],
  firmaId = 'ag-sembol'
): Promise<void> {
  if (!korisnici.length) return;
  const redovi = korisnici.map(
    (k) => appUserVoRed(k, firmaId) as unknown as Record<string, unknown>
  );
  await ispratiIliZacuvajOffline('app_users', redovi);
}

export async function zacuvajAdminLozinkaVoSupabase(
  novaLozinka: string,
  firmaId = 'ag-sembol'
): Promise<void> {
  const cista = novaLozinka.trim();
  if (!cista) return;
  await ispratiIliZacuvajOffline('app_users', [
    {
      id: `admin-${firmaId}`,
      company_id: firmaId,
      username: 'admin',
      password: cista,
      role: 'admin',
      name: 'Администратор',
    },
  ]);
}
