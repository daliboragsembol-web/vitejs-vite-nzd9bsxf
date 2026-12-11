import { ispratiIliZacuvajOffline } from '../offline/offlineSinhronizacija';
import { zemiOdTabela } from './supabaseBaranja';

export interface RedAppUserBaza {
  id: string;
  company_id: string;
  username: string;
  password: string;
  role: string;
  name?: string | null;
}

export interface RedStoreBaza {
  id: string;
  company_id: string;
  code?: string | null;
  name: string;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  lat?: number | null;
  lng?: number | null;
  is_active?: boolean;
  extra_data?: Record<string, unknown>;
}

export async function zemiKorisniciOdBaza(
  firmaId = 'ag-sembol'
): Promise<RedAppUserBaza[]> {
  return zemiOdTabela<RedAppUserBaza>('app_users', {
    company_id: `eq.${firmaId}`,
  });
}

export async function zemiDukaniOdBaza(
  firmaId = 'ag-sembol'
): Promise<RedStoreBaza[]> {
  return zemiOdTabela<RedStoreBaza>('stores', {
    company_id: `eq.${firmaId}`,
  });
}

export async function zacuvajKorisnikVoBaza(
  korisnik: RedAppUserBaza
): Promise<void> {
  await ispratiIliZacuvajOffline('app_users', [
    korisnik as unknown as Record<string, unknown>,
  ]);
}

export async function zacuvajDukanVoBaza(
  dukan: RedStoreBaza
): Promise<void> {
  await ispratiIliZacuvajOffline('stores', [
    dukan as unknown as Record<string, unknown>,
  ]);
}
