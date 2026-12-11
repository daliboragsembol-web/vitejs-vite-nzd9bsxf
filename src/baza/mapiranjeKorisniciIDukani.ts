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

export function redVoAppUser(red: RedAppUserBaza): AppUser {
  return {
    id: red.id,
    username: red.username,
    password: red.password,
    role: normalizirajUloga(red.role),
    name: red.name ?? undefined,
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
      ? red.extra_data
      : {};

  return {
    ...(dopolnitelno as Partial<StoreRecord>),
    id: red.id,
    name: red.name,
    code: red.code ?? (dopolnitelno as Partial<StoreRecord>).code,
    address: red.address ?? (dopolnitelno as Partial<StoreRecord>).address,
    city: red.city ?? (dopolnitelno as Partial<StoreRecord>).city,
    phone: red.phone ?? (dopolnitelno as Partial<StoreRecord>).phone,
    lat:
      typeof red.lat === 'number'
        ? red.lat
        : (dopolnitelno as Partial<StoreRecord>).lat,
    lng:
      typeof red.lng === 'number'
        ? red.lng
        : (dopolnitelno as Partial<StoreRecord>).lng,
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
    code: typeof zapis.code === 'string' ? zapis.code : null,
    name: dukan.name,
    address: typeof zapis.address === 'string' ? zapis.address : null,
    city: typeof zapis.city === 'string' ? zapis.city : null,
    phone: typeof zapis.phone === 'string' ? zapis.phone : null,
    lat: latVrednost,
    lng: lngVrednost,
    is_active: true,
    extra_data: lesniPodatoci,
  };
}
