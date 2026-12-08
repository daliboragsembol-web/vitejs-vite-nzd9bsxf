import React, { useEffect, useRef } from 'react';
import { X, ExternalLink } from 'lucide-react';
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

function ensureLeafletLoaded(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (window.L) {
      resolve(window.L);
      return;
    }

    if (!document.getElementById('leaflet-css-cdn')) {
      const link = document.createElement('link');
      link.id = 'leaflet-css-cdn';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }

    const existingScript = document.getElementById(
      'leaflet-js-cdn'
    ) as HTMLScriptElement | null;
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(window.L));
      existingScript.addEventListener('error', reject);
      return;
    }

    const script = document.createElement('script');
    script.id = 'leaflet-js-cdn';
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => resolve(window.L);
    script.onerror = reject;
    document.body.appendChild(script);
  });
}

export default function CelaRutaMapaModal({
  storeIds,
  storeById,
  onClose,
}: CelaRutaMapaModalProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);

  const items = (storeIds || []).map((id, idx) => {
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
    if (!storeIds || !mapContainerRef.current) return;

    let cancelled = false;

    ensureLeafletLoaded()
      .then((L) => {
        if (cancelled || !mapContainerRef.current || !L) return;

        if (mapInstanceRef.current) {
          mapInstanceRef.current.remove();
          mapInstanceRef.current = null;
        }

        const defaultCenter: [number, number] = [41.9981, 21.4254];
        const map = L.map(mapContainerRef.current, {
          zoomControl: true,
        }).setView(defaultCenter, 10);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap',
          maxZoom: 19,
        }).addTo(map);

        const latLngs: Array<[number, number]> = [];

        validPoints.forEach((pt) => {
          const lat = pt.coords!.lat;
          const lng = pt.coords!.lng;
          latLngs.push([lat, lng]);

          const numberedIcon = L.divIcon({
            className: 'custom-numbered-pin',
            html: `<div style="background:#2563eb;color:#fff;border:2px solid #fff;border-radius:9999px;width:26px;height:26px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${pt.index}</div>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          });

          L.marker([lat, lng], { icon: numberedIcon })
            .addTo(map)
            .bindPopup(
              `<b>#${pt.index} [${pt.code}]</b><br/>${pt.name}`
            );
        });

        if (latLngs.length > 1) {
          L.polyline(latLngs, {
            color: '#2563eb',
            weight: 3,
            opacity: 0.75,
          }).addTo(map);
        }

        if (latLngs.length === 1) {
          map.setView(latLngs[0], 15);
        } else if (latLngs.length > 1) {
          map.fitBounds(latLngs, { padding: [30, 30] });
        }

        mapInstanceRef.current = map;
        setTimeout(() => {
          if (mapInstanceRef.current) {
            mapInstanceRef.current.invalidateSize();
          }
        }, 120);
      })
      .catch(() => {
        // Ако нема интернет за мапата, листата подолу останува достапна
      });

    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [storeIds]);

  if (!storeIds) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-2 md:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full p-3.5 space-y-2.5 shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-base font-extrabold text-slate-900">
              Цела рута на мапа ({storeIds.length} дуќани)
            </div>
            <div className="text-xs text-slate-600">
              Со координати: <b>{validPoints.length}</b>/{storeIds.length}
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

        <div
          ref={mapContainerRef}
          className="w-full h-80 md:h-96 rounded-xl border border-slate-300 bg-slate-100 overflow-hidden"
        />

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
