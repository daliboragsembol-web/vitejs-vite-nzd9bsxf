import React, { useEffect, useRef, useState } from 'react';
import { X, MapPin } from 'lucide-react';
import type { StoreRecord } from '../types/store';
import { parseLatLng } from '../predlog-ruta/predlogRuta';
import { calcDistanceKm } from './commRouteStorage';

interface CelaRutaMapaModalProps {
  storeIds: string[] | null;
  storeById: Map<string, StoreRecord>;
  onClose: () => void;
}

declare global {
  interface Window {
    L?: any;
  }
}

const RESOLVED_CACHE_KEY = 'comm_resolved_short_urls_v2';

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

function loadResolvedCache(): Record<string, { lat: number; lng: number }> {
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

function saveResolvedCache(cache: Record<string, { lat: number; lng: number }>) {
  try {
    localStorage.setItem(RESOLVED_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

function injectCss(id: string, href: string) {
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

function injectScript(id: string, src: string): Promise<any> {
  return new Promise((resolve, reject) => {
    if (window.L) {
      resolve(window.L);
      return;
    }
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () =>
        window.L ? resolve(window.L) : reject()
      );
      existing.addEventListener('error', reject);
      return;
    }
    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = true;
    script.onload = () => (window.L ? resolve(window.L) : reject());
    script.onerror = reject;
    document.body.appendChild(script);
  });
}

async function ensureLeaflet(): Promise<any> {
  if (typeof window !== 'undefined' && window.L) return window.L;

  injectCss(
    'leaflet-css-primary',
    'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'
  );

  try {
    return await injectScript(
      'leaflet-js-primary',
      'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js'
    );
  } catch {
    injectCss(
      'leaflet-css-fallback',
      'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
    );
    return await injectScript(
      'leaflet-js-fallback',
      'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
    );
  }
}

export default function CelaRutaMapaModal({
  storeIds,
  storeById,
  onClose,
}: CelaRutaMapaModalProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<any>(null);
  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [resolvedMap, setResolvedMap] = useState<
    Record<string, { lat: number; lng: number }>
  >(loadResolvedCache);
  const [isResolvingLinks, setIsResolvingLinks] = useState<boolean>(false);

  const isOpen = Array.isArray(storeIds);
  const safeIds = isOpen ? storeIds : [];

  useEffect(() => {
    if (!isOpen) return;

    const unresolvedUrls = new Set<string>();
    safeIds.forEach((id) => {
      const st: any = storeById.get(String(id));
      if (!st) return;
      const direct = parseLatLng(st);
      if (direct && isInRegion(direct)) return;
      const loc = String(st?.location || '').trim();
      if (loc.startsWith('http') && !resolvedMap[loc]) {
        unresolvedUrls.add(loc);
      }
    });

    if (unresolvedUrls.size === 0) return;

    let cancelled = false;
    setIsResolvingLinks(true);

    fetch('/api/resolve-maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls: Array.from(unresolvedUrls) }),
    })
      .then((r) => (r.ok ? r.json() : { results: {} }))
      .then((data) => {
        if (cancelled) return;
        const incoming = data?.results || {};
        const validIncoming: Record<string, { lat: number; lng: number }> = {};
        Object.keys(incoming).forEach((k) => {
          if (isInRegion(incoming[k])) {
            validIncoming[k] = incoming[k];
          }
        });
        if (Object.keys(validIncoming).length > 0) {
          setResolvedMap((prev) => {
            const merged = { ...prev, ...validIncoming };
            saveResolvedCache(merged);
            return merged;
          });
        }
      })
      .catch(() => {
        // ignore
      })
      .finally(() => {
        if (!cancelled) setIsResolvingLinks(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, safeIds.join(',')]);

  const items = safeIds.map((id, idx) => {
    const st: any = storeById.get(String(id));
    const loc = String(st?.location || '').trim();
    const rawCoords = parseLatLng(st) || (loc ? resolvedMap[loc] || null : null);
    const coords = isInRegion(rawCoords) ? rawCoords : null;
    return {
      index: idx + 1,
      id: String(id),
      code: st?.code || '—',
      name: st?.name || 'Дуќан',
      coords,
    };
  });

  const validPoints = items.filter((p) => p.coords !== null);

  let totalKm = 0;
  const legDistances = items.map((_, i) => {
    if (i === 0 || !items[i - 1].coords || !items[i].coords) return null;
    const d = calcDistanceKm(items[i - 1].coords!, items[i].coords!);
    totalKm += d;
    return d;
  });

  useEffect(() => {
    if (!isOpen) return;

    setMapStatus('loading');
    let cancelled = false;

    const timer = setTimeout(() => {
      if (cancelled || !mapRef.current) return;

      ensureLeaflet()
        .then((L) => {
          if (cancelled || !mapRef.current || !L) return;

          if (leafletMapRef.current) {
            leafletMapRef.current.remove();
            leafletMapRef.current = null;
          }

          const map = L.map(mapRef.current, {
            zoomControl: true,
          }).setView([41.9981, 21.4254], 10);

          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap',
            maxZoom: 19,
          }).addTo(map);

          const latLngs: Array<[number, number]> = [];

          validPoints.forEach((pt) => {
            const lat = pt.coords!.lat;
            const lng = pt.coords!.lng;
            latLngs.push([lat, lng]);

            const isFirst = pt.index === 1;
            const isLast = pt.index === items.length;
            const bg = isFirst ? '#16a34a' : isLast ? '#dc2626' : '#2563eb';

            const icon = L.divIcon({
              className: 'ruta-num-pin',
              html: `<div style="background:${bg};color:#fff;border:2px solid #fff;border-radius:9999px;width:26px;height:26px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${pt.index}</div>`,
              iconSize: [26, 26],
              iconAnchor: [13, 13],
            });

            L.marker([lat, lng], { icon })
              .addTo(map)
              .bindPopup(`<b>#${pt.index} [${pt.code}]</b><br/>${pt.name}`);
          });

          if (latLngs.length > 1) {
            L.polyline(latLngs, {
              color: '#2563eb',
              weight: 3.5,
              opacity: 0.85,
            }).addTo(map);
          }

          if (latLngs.length === 1) {
            map.setView(latLngs[0], 15);
          } else if (latLngs.length > 1) {
            map.fitBounds(latLngs, { padding: [32, 32] });
          }

          leafletMapRef.current = map;
          setMapStatus('ready');

          setTimeout(() => {
            leafletMapRef.current?.invalidateSize?.();
          }, 150);
        })
        .catch(() => {
          if (!cancelled) setMapStatus('error');
        });
    }, 80);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, [isOpen, safeIds.join(','), validPoints.length]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-2 md:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full p-3.5 space-y-2.5 shadow-2xl max-h-[94vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-base font-extrabold text-slate-900">
              Цела рута на мапа ({safeIds.length} дуќани)
            </div>
            <div className="text-xs text-slate-600">
              Прикажани на мапа: <b>{validPoints.length}</b> / {safeIds.length}
              {isResolvingLinks && (
                <span className="ml-2 text-blue-600 font-bold">
                  (се вчитуваат скратените линкови...)
                </span>
              )}
              {totalKm > 0 && (
                <span>
                  {' '}
                  • Вкупна идеална линија: <b>{totalKm.toFixed(1)} km</b>
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative w-full h-80 md:h-[430px] rounded-xl border border-slate-300 bg-slate-100 overflow-hidden">
          <div ref={mapRef} className="w-full h-full" />
          {mapStatus === 'loading' && (
            <div className="absolute inset-0 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-700 bg-slate-100/90">
              <MapPin className="w-4 h-4 text-blue-600 animate-bounce" />
              <span>Се вчитува мапата со сите точки...</span>
            </div>
          )}
        </div>

        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto">
          {items.map((pt, idx) => (
            <div
              key={`${pt.id}-${pt.index}`}
              className="px-3 py-1.5 flex items-center justify-between gap-2"
            >
              <div className="text-xs font-extrabold text-slate-900 truncate">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] mr-1.5">
                  {pt.index}
                </span>
                <span className="text-[10px] font-semibold text-slate-500">
                  [{pt.code}]
                </span>{' '}
                {pt.name}
                {!pt.coords && (
                  <span className="text-rose-600 text-[10px] font-bold ml-1.5">
                    {isResolvingLinks ? '(се чита...)' : '(нема локација)'}
                  </span>
                )}
                {legDistances[idx] !== null && (
                  <span className="text-blue-700 font-bold ml-1.5">
                    (+{legDistances[idx]!.toFixed(1)} km)
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
Замени го и целиот src/navigacija/navigacija.ts за и тој да го користи истиот клуч comm_resolved_short_urls_v2 и истиот географски филтер:

TypeScript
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
