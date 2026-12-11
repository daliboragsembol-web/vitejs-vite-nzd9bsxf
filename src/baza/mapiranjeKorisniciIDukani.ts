import type { AppUser, UserRole } from '../App';
import type { StoreRecord } from '../types/store';
import type { RedAppUserBaza, RedStoreBaza } from './korisniciIDukani';

function normalizirajUloga(uloga?: string): UserRole {
  if (uloga === 'vozac' || uloga === 'driver') return 'driver';
  if (uloga === 'magacin' || uloga === 'warehouse') return 'warehouse';
  if (uloga === 'supervizor') return 'supervizor';
  if (uloga === 'administracija') return 'administracija';
  return 'commercialist';
}

function bezbedenTekst(vrednost: unknown, rezerva = ''): string {
  if (typeof vrednost === 'string') return vrednost;
  if (typeof vrednost === 'number') return String(vrednost);
  return rezerva;
}

export function redVoAppUser(red: RedAppUserBaza): AppUser {
  return {
    id: bezbedenTekst(red.id),
    username: bezbedenTekst(red.username),
    password: bezbedenTekst(red.password),
    role: normalizirajUloga(red.role),
    name: red.name ? bezbedenTekst(red.name) : undefined,
  };
}

export function appUserVoRed(
  korisnik: AppUser,
  firmaId = 'ag-sembol'
): RedAppUserBaza {
  return {
    id: korisnik.id,
    company_id: firmaId,
    username: korisnik.username,
    password: korisnik.password,
    role: korisnik.role,
    name: korisnik.name ?? null,
  };
}

export function redVoStoreRecord(red: RedStoreBaza): StoreRecord {
  const dopolnitelno =
    red.extra_data && typeof red.extra_data === 'object'
      ? (red.extra_data as Record<string, unknown>)
      : {};

  const cistZapis: Record<string, unknown> = {};
  Object.entries(dopolnitelno).forEach(([kluc, vrednost]) => {
    if (vrednost !== undefined && vrednost !== null) {
      cistZapis[kluc] = vrednost;
    }
  });

  const ime = bezbedenTekst(
    red.name ?? cistZapis.name ?? cistZapis.storeName ?? cistZapis.title,
    'Дуќан'
  );
  const sifra = bezbedenTekst(
    red.code ?? cistZapis.code ?? cistZapis.storeCode
  );
  const adresa = bezbedenTekst(red.address ?? cistZapis.address);
  const grad = bezbedenTekst(red.city ?? cistZapis.city);
  const telefon = bezbedenTekst(red.phone ?? cistZapis.phone);

  return {
    ...(cistZapis as Partial<StoreRecord>),
    id: bezbedenTekst(red.id),
    name: ime,
    code: sifra,
    address: adresa,
    city: grad,
    phone: telefon,
    lat:
      typeof red.lat === 'number'
        ? red.lat
        : typeof cistZapis.lat === 'number'
          ? cistZapis.lat
          : undefined,
    lng:
      typeof red.lng === 'number'
        ? red.lng
        : typeof cistZapis.lng === 'number'
          ? cistZapis.lng
          : undefined,
  } as StoreRecord;
}

export function storeRecordVoRed(
  dukan: StoreRecord,
  firmaId = 'ag-sembol'
): RedStoreBaza {
  const zapis = dukan as unknown as Record<string, unknown>;
  const latVrednost = typeof zapis.lat === 'number' ? zapis.lat : null;
  const lngVrednost = typeof zapis.lng === 'number' ? zapis.lng : null;

  const lesniPodatoci: Record<string, unknown> = {};
  Object.entries(zapis).forEach(([kluc, vrednost]) => {
    if (
      kluc === 'id' ||
      kluc === 'code' ||
      kluc === 'name' ||
      kluc === 'address' ||
      kluc === 'city' ||
      kluc === 'phone' ||
      kluc === 'lat' ||
      kluc === 'lng'
    ) {
      return;
    }
    if (vrednost !== undefined && vrednost !== null && vrednost !== '') {
      lesniPodatoci[kluc] = vrednost;
    }
  });

  return {
    id: dukan.id,
    company_id: firmaId,
    code: bezbedenTekst(zapis.code) || null,
    name: bezbedenTekst(dukan.name, 'Дуќан'),
    address: bezbedenTekst(zapis.address) || null,
    city: bezbedenTekst(zapis.city) || null,
    phone: bezbedenTekst(zapis.phone) || null,
    lat: latVrednost,
    lng: lngVrednost,
    is_active: true,
    extra_data: lesniPodatoci,
  };
}
