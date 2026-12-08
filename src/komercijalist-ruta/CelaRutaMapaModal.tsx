import React, { useEffect, useRef, useState } from 'react';
import { X, ExternalLink, MapPin } from 'lucide-react';
import type { StoreRecord } from '../types/store';
import { parseLatLng } from '../predlog-ruta/predlogRuta';
import {
  buildSingleStopMapsUrl,
  launchExternalUrl,
} from '../navigacija/navigacija';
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

function loadLeafletOnce(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && window.L) {
      resolve(window.L);
      return;
    }

    if (!document.getElementById('leaflet-css-link')) {
      const css = document.createElement('link');
      css.id = 'leaflet-css-link';
      css.rel = 'stylesheet';
      css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(css);
    }

    const existing = document.getElementById(
      'leaflet-js-script'
    ) as HTMLScriptElement | null;
    if (existing) {
      if (window.L) {
        resolve(window.L);
        return;
      }
      existing.addEventListener('load', () =>
        window.L ? resolve(window.L) : reject()
      );
      existing.addEventListener('error', reject);
      return;
    }

    const js = document.createElement('script');
    js.id = 'leaflet-js-script';
    js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.async = true;
    js.onload = () => (window.L ? resolve(window.L) : reject());
    js.onerror = reject;
    document.body.appendChild(js);
  });
}

export default function CelaRutaMapaModal({
  storeIds,
  storeById,
  onClose,
}: CelaRutaMapaModalProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState<boolean>(false);

  const isOpen = Array.isArray(storeIds);
  const safeIds = isOpen ? storeIds : [];

  const items = safeIds.map((id, idx) => {
    const st: any = storeById.get(String(id));
    return {
      index: idx + 1,
      id: String(id),
      code: st?.code || '—',
      name: st?.name || 'Дуќан',
      coords: parseLatLng(st),
      singleUrl: buildSingleStopMapsUrl(String(id), storeById),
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

    setMapReady(false);
    let cancelled = false;

    const timer = setTimeout(() => {
      if (cancelled || !mapRef.current) return;

      loadLeafletOnce()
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

            const icon = L.divIcon({
              className: 'ruta-num-marker',
              html: `<div style="background:#2563eb;color:#fff;border:2px solid #fff;border-radius:9999px;width:26px;height:26px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${pt.index}</div>`,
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
              weight: 3,
              opacity: 0.8,
            }).addTo(map);
          }

          if (latLngs.length === 1) {
            map.setView(latLngs[0], 15);
          } else if (latLngs.length > 1) {
            map.fitBounds(latLngs, { padding: [30, 30] });
          }

          leafletMapRef.current = map;
          setMapReady(true);
          setTimeout(() => {
            leafletMapRef.current?.invalidateSize?.();
          }, 150);
        })
        .catch(() => {
          if (!cancelled) setMapReady(false);
        });
    }, 60);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, [isOpen, safeIds.join(',')]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-2 md:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full p-3.5 space-y-2.5 shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-base font-extrabold text-slate-900">
              Цела рута на мапа ({safeIds.length} дуќани)
            </div>
            <div className="text-xs text-slate-600">
              Со координати: <b>{validPoints.length}</b>/{safeIds.length}
              {totalKm > 0 && (
                <span>
                  {' '}
                  • Вкупно растојание: <b>{totalKm.toFixed(1)} km</b>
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

        <div className="relative w-full h-72 md:h-96 rounded-xl border border-slate-300 bg-slate-100 overflow-hidden">
          <div ref={mapRef} className="w-full h-full" />
          {!mapReady && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs font-bold text-slate-600 bg-slate-100/90 p-3 text-center">
              <MapPin className="w-5 h-5 text-blue-600" />
              <span>
                Се вчитува мапата... Ако нема интернет за мапата, сите{' '}
                {safeIds.length} точки (1..{safeIds.length}) се подолу во
                листата.
              </span>
            </div>
          )}
        </div>

        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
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
                    (нема локација)
                  </span>
                )}
                {legDistances[idx] !== null && (
                  <span className="text-blue-700 font-bold ml-1.5">
                    (+{legDistances[idx]!.toFixed(1)} km)
                  </span>
                )}
              </div>
              {pt.singleUrl && (
                <button
                  type="button"
                  onClick={() => launchExternalUrl(pt.singleUrl!)}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                >
                  <ExternalLink className="w-3 h-3" />
                  Навигација
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
