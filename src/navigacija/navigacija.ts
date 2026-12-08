import type { StoreRecord } from '../types/store';
import {
  extractCoordsOrQueryFromMapsUrl,
  parseLatLng,
} from '../predlog-ruta/predlogRuta';

export const ROUTE_CHUNK_SIZE = 9;

export function getStoreWaypointString(
  storeId: string,
  storeById: Map<string, StoreRecord>
): string {
  const st: any = storeById.get(String(storeId));
  if (!st) return '';

  const coords = parseLatLng(st);
  if (coords) {
    return `${coords.lat},${coords.lng}`;
  }

  const loc = String(st.location || '').trim();
  if (loc) {
    if (loc.startsWith('http://') || loc.startsWith('https://')) {
      const extracted = extractCoordsOrQueryFromMapsUrl(loc);
      if (extracted) return extracted;
    } else {
      return loc;
    }
  }

  return [st.address, st.name, st.city || st.route, 'North Macedonia']
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .join(', ');
}

export function buildSingleStopMapsUrl(
  storeId: string,
  storeById: Map<string, StoreRecord>
): string {
  const st: any = storeById.get(String(storeId));
  const coords = st ? parseLatLng(st) : null;
  if (coords) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      `${coords.lat},${coords.lng}`
    )}&travelmode=driving`;
  }
  const loc = String(st?.location || '').trim();
  if (loc.startsWith('http://') || loc.startsWith('https://')) {
    return loc;
  }
  const target = getStoreWaypointString(storeId, storeById);
  if (!target) return '';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    target
  )}&travelmode=driving`;
}

export function buildBatchMapsUrl(
  storeIds: string[],
  storeById: Map<string, StoreRecord>
): string {
  const targets = storeIds
    .map((id) => getStoreWaypointString(id, storeById))
    .filter(Boolean);

  if (!targets.length) return '';
  if (targets.length === 1) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      targets[0]
    )}&travelmode=driving`;
  }

  const limited = targets.slice(0, ROUTE_CHUNK_SIZE);
  const destination = limited[limited.length - 1];
  const waypoints = limited.slice(0, -1).join('|');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    destination
  )}&waypoints=${encodeURIComponent(waypoints)}&travelmode=driving`;
}

export function getRouteBatches(storeIds: string[]): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < storeIds.length; i += ROUTE_CHUNK_SIZE) {
    chunks.push(storeIds.slice(i, i + ROUTE_CHUNK_SIZE));
  }
  return chunks;
}

export function launchExternalUrl(url: string): void {
  if (!url) return;
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (!win) {
    window.location.href = url;
  }
}
