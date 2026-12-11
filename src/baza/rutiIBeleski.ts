import type {
  CommercialistDeliveryNote,
  DriverRoutePlan,
} from '../aplikacija/vidoviIRuti';
import { ispratiIliZacuvajOffline } from '../offline/offlineSinhronizacija';

export async function zacuvajRutiVoSupabase(
  ruti: DriverRoutePlan[],
  firmaId = 'ag-sembol'
): Promise<void> {
  if (!ruti.length) return;
  const redovi = ruti.map((r) => ({
    id: r.id,
    company_id: firmaId,
    driver_username: r.driverUsername,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    is_active: r.isActive,
    full_route_loaded: r.fullRouteLoaded ?? false,
    stops: r.stops,
  }));
  await ispratiIliZacuvajOffline(
    'driver_routes',
    redovi as unknown as Record<string, unknown>[]
  );
}

export async function zacuvajBeleskiVoSupabase(
  beleski: CommercialistDeliveryNote[],
  firmaId = 'ag-sembol'
): Promise<void> {
  if (!beleski.length) return;
  const redovi = beleski.map((b) => ({
    id: b.id,
    company_id: firmaId,
    store_id: b.storeId,
    commercialist_username: b.commercialistUsername,
    date_key: b.dateKey,
    note_text: b.noteText,
    created_at: b.createdAt,
  }));
  await ispratiIliZacuvajOffline(
    'commercialist_notes',
    redovi as unknown as Record<string, unknown>[]
  );
}
