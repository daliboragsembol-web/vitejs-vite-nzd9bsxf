import type { StoreRecord } from '../types/store';
import {
  extractCoordsOrQueryFromMapsUrl,
  parseLatLng,
} from '../predlog-ruta/predlogRuta';

export const ROUTE_CHUNK_SIZE = 9;
export const RESOLVED_CACHE_KEY = 'comm_resolved_short_urls_v2';

function isInRegion(coords: { lat: number; lng: number } | null): boolean {
  if (!coords) return false;
  return (
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= 40.0 &&
    coords.lat <= 43.5 &&
    coords.lng >= 19.5 &&
    coords.lng <= 24.0
  );
}

export function loadShortUrlCache(): Record<
  string,
  { lat: number; lng: number }
> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(RESOLVED_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const clean: Record<string, { lat: number; lng: number }> = {};
    Object.keys(parsed || {}).forEach((k) => {
      if (isInRegion(parsed[k])) {
        clean[k] = parsed[k];
      }
    });
    return clean;
  } catch {
    return {};
  }
}

export function saveShortUrlCache(
  cache: Record<string, { lat: number; lng: number }>
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(RESOLVED_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // игнорирај
  }
}

export function getCachedShortUrlCoords(
  rawLoc: string
): { lat: number; lng: number } | null {
  const loc = String(rawLoc || '').trim();
  if (!loc) return null;
  const cache = loadShortUrlCache();
  const hit = cache?.[loc];
  return isInRegion(hit) ? hit : null;
}

export async function resolveMissingShortUrls(
  storeIds: string[],
  storeById: Map<string, StoreRecord>
): Promise<void> {
  const cache = loadShortUrlCache();
  const toResolve = new Set<string>();

  storeIds.forEach((id) => {
    const st: any = storeById.get(String(id));
    if (!st) return;
    const direct = parseLatLng(st);
    if (direct && isInRegion(direct)) return;
    const loc = String(st.location || '').trim();
    if (loc.startsWith('http') && !cache[loc]) {
      toResolve.add(loc);
    }
  });

  if (toResolve.size === 0) return;

  try {
    const resp = await fetch('/api/resolve-maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls: Array.from(toResolve) }),
    });
    if (!resp.ok) return;
    const data = await resp.json();
    const incoming = data?.results || {};
    const validIncoming: Record<string, { lat: number; lng: number }> = {};
    Object.keys(incoming).forEach((k) => {
      if (isInRegion(incoming[k])) {
        validIncoming[k] = incoming[k];
      }
    });
    if (Object.keys(validIncoming).length > 0) {
      saveShortUrlCache({ ...cache, ...validIncoming });
    }
  } catch {
    // игнорирај
  }
}

export function getStoreWaypointString(
  storeId: string,
  storeById: Map<string, StoreRecord>
): string {
  const st: any = storeById.get(String(storeId));
  if (!st) return '';

  const coords = parseLatLng(st);
  if (coords && isInRegion(coords)) {
    return `${coords.lat},${coords.lng}`;
  }

  const loc = String(st.location || '').trim();
  const cachedCoords = getCachedShortUrlCoords(loc);
  if (cachedCoords) {
    return `${cachedCoords.lat},${cachedCoords.lng}`;
  }

  if (loc) {
    if (loc.startsWith('http://') || loc.startsWith('https://')) {
      const extracted = extractCoordsOrQueryFromMapsUrl(loc);
      if (extracted) return extracted;
      return '';
    }
    return loc;
  }

  const place = String(st.city || st.address || '').trim();
  if (place) {
    return [st.name, place, 'North Macedonia']
      .map((x) => String(x || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  return '';
}

export function buildSingleStopMapsUrl(
  storeId: string,
  storeById: Map<string, StoreRecord>
): string {
  const st: any = storeById.get(String(storeId));
  const coords = st ? parseLatLng(st) : null;
  if (coords && isInRegion(coords)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      `${coords.lat},${coords.lng}`
    )}&travelmode=driving`;
  }

  const loc = String(st?.location || '').trim();
  const cachedCoords = getCachedShortUrlCoords(loc);
  if (cachedCoords) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      `${cachedCoords.lat},${cachedCoords.lng}`
    )}&travelmode=driving`;
  }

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
