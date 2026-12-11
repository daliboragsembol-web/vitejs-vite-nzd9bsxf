import type { AppUser } from '../App';
import type { StoreRecord } from '../types/store';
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
import { zacuvajVoTabela } from './supabaseBaranja';

export async function povleciKorisniciIDukaniOdSupabase(
  firmaId = 'ag-sembol'
): Promise<{
  korisnici: AppUser[] | null;
  dukani: StoreRecord[] | null;
}> {
  const [redoviKorisnici, redoviDukani] = await Promise.all([
    zemiKorisniciOdBaza(firmaId),
    zemiDukaniOdBaza(firmaId),
  ]);

  const vraboteni = Array.isArray(redoviKorisnici)
    ? redoviKorisnici
        .filter(
          (r) =>
            r.username.trim().toLowerCase() !== 'admin' &&
            r.role.trim().toLowerCase() !== 'admin'
        )
        .map(redVoAppUser)
    : null;

  return {
    korisnici: vraboteni,
    dukani: Array.isArray(redoviDukani)
      ? redoviDukani.map(redVoStoreRecord)
      : null,
  };
}

export async function zacuvajSiteDukaniVoSupabase(
  dukani: StoreRecord[],
  firmaId = 'ag-sembol'
): Promise<void> {
  if (!dukani.length) return;
  const redovi = dukani.map(
    (d) => storeRecordVoRed(d, firmaId) as unknown as Record<string, unknown>
  );

  const goleminaPaket = 50;
  for (let i = 0; i < redovi.length; i += goleminaPaket) {
    const paket = redovi.slice(i, i + goleminaPaket);
    await zacuvajVoTabela('stores', paket);
  }
}

export async function zacuvajSiteKorisniciVoSupabase(
  korisnici: AppUser[],
  firmaId = 'ag-sembol'
): Promise<void> {
  const cistiKorisnici = korisnici.filter(
    (k) => k.username.trim().toLowerCase() !== 'admin'
  );
  if (!cistiKorisnici.length) return;
  const redovi = cistiKorisnici.map(
    (k) => appUserVoRed(k, firmaId) as unknown as Record<string, unknown>
  );
  await zacuvajVoTabela('app_users', redovi);
}

export async function zacuvajAdminLozinkaVoSupabase(
  novaLozinka: string,
  firmaId = 'ag-sembol'
): Promise<void> {
  const cista = novaLozinka.trim();
  if (!cista) return;
  await zacuvajVoTabela('app_users', [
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
