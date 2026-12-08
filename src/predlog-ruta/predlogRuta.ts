import type { StoreRecord } from '../types/store';

export function extractCoordsOrQueryFromMapsUrl(rawUrl: string): string {
  const url = rawUrl.trim();
  if (!url) return '';

  const atMatch = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) return `${atMatch[1]},${atMatch[2]}`;

  const dMatch = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (dMatch) return `${dMatch[1]},${dMatch[2]}`;

  const slashPairMatch = url.match(
    /\/(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})(?:\/|$|\?)/
  );
  if (slashPairMatch) return `${slashPairMatch[1]},${slashPairMatch[2]}`;

  try {
    const parsed = new URL(url);
    const qParam =
      parsed.searchParams.get('q') ||
      parsed.searchParams.get('query') ||
      parsed.searchParams.get('destination') ||
      parsed.searchParams.get('ll');
    if (qParam) return decodeURIComponent(qParam).trim();

    const placeMatch = parsed.pathname.match(/\/place\/([^/]+)/);
    if (placeMatch && placeMatch[1]) {
      return decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
    }
  } catch {
    // Игнорирај невалиден URL
  }

  return '';
}

export function parsePairFromText(
  text: string
): { lat: number; lng: number } | null {
  const pairMatch = text.match(
    /(-?\d{1,2}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)/
  );
  if (!pairMatch) return null;
  const lat = Number(pairMatch[1]);
  const lng = Number(pairMatch[2]);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0)
  ) {
    return { lat, lng };
  }
  return null;
}

export function parseLatLng(st: any): { lat: number; lng: number } | null {
  const rawLat = Number(st?.lat ?? st?.latitude ?? st?.y);
  const rawLng = Number(st?.lng ?? st?.longitude ?? st?.x);
  if (
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLng) &&
    Math.abs(rawLat) <= 90 &&
    Math.abs(rawLng) <= 180 &&
    (rawLat !== 0 || rawLng !== 0)
  ) {
    return { lat: rawLat, lng: rawLng };
  }

  const candidateFields = [
    String(st?.location || '').trim(),
    String(st?.coords || '').trim(),
    String(st?.coordinates || '').trim(),
    String(st?.mapsUrl || '').trim(),
    String(st?.address || '').trim(),
  ].filter(Boolean);

  for (const field of candidateFields) {
    const extracted = field.startsWith('http')
      ? extractCoordsOrQueryFromMapsUrl(field)
      : field;
    const parsed = parsePairFromText(extracted || field);
    if (parsed) return parsed;
  }

  return null;
}

export function normalizeLocationToDecimal(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const extracted = trimmed.startsWith('http')
    ? extractCoordsOrQueryFromMapsUrl(trimmed)
    : trimmed;
  const parsed = parsePairFromText(extracted || trimmed);
  if (parsed) {
    return `${parsed.lat}, ${parsed.lng}`;
  }
  return trimmed;
}

export function drivingDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const latMidRad = toRad((a.lat + b.lat) / 2);
  const dx = (b.lng - a.lng) * 111.32 * Math.cos(latMidRad);
  const dy = (b.lat - a.lat) * 110.574;
  return Math.sqrt(dx * dx + dy * dy);
}

export function optimizeDrivingOrder(
  points: Array<{ id: string; coords: { lat: number; lng: number } }>
): string[] {
  if (points.length <= 2) {
    return points.map((p) => p.id);
  }

  let bestTour: Array<{ id: string; coords: { lat: number; lng: number } }> | null =
    null;
  let bestTourCost = Infinity;

  const startCandidates =
    points.length > 25
      ? [0, Math.floor(points.length / 2), points.length - 1]
      : points.map((_, i) => i);

  for (const startIdx of startCandidates) {
    const remaining = [...points];
    const tour = [remaining.splice(startIdx, 1)[0]];

    while (remaining.length > 0) {
      const last = tour[tour.length - 1].coords;
      let bestIdx = 0;
      let bestDist = drivingDistanceKm(last, remaining[0].coords);
      for (let i = 1; i < remaining.length; i++) {
        const d = drivingDistanceKm(last, remaining[i].coords);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      tour.push(remaining.splice(bestIdx, 1)[0]);
    }

    let improved = true;
    let guard = 0;
    while (improved && guard < 120) {
      improved = false;
      guard += 1;
      for (let i = 0; i < tour.length - 2; i++) {
        for (let k = i + 2; k < tour.length; k++) {
          const a = tour[i].coords;
          const b = tour[i + 1].coords;
          const c = tour[k - 1].coords;
          const d = k < tour.length ? tour[k].coords : null;

          const currentEdges =
            drivingDistanceKm(a, b) + (d ? drivingDistanceKm(c, d) : 0);
          const swappedEdges =
            drivingDistanceKm(a, c) + (d ? drivingDistanceKm(b, d) : 0);

          if (swappedEdges + 0.01 < currentEdges) {
            const reversedSegment = tour.slice(i + 1, k).reverse();
            tour.splice(i + 1, k - (i + 1), ...reversedSegment);
            improved = true;
          }
        }
      }
    }

    let cost = 0;
    for (let i = 0; i < tour.length - 1; i++) {
      cost += drivingDistanceKm(tour[i].coords, tour[i + 1].coords);
    }

    if (cost < bestTourCost) {
      bestTourCost = cost;
      bestTour = tour;
    }
  }

  return (bestTour || points).map((p) => p.id);
}

export function buildSuggestedOrder(
  storeIds: string[],
  storeById: Map<string, StoreRecord>
): string[] {
  const withCoords: Array<{ id: string; coords: { lat: number; lng: number } }> =
    [];
  const withoutCoords: string[] = [];

  storeIds.forEach((id) => {
    const st = storeById.get(id);
    const coords = st ? parseLatLng(st) : null;
    if (coords) {
      withCoords.push({ id, coords });
    } else {
      withoutCoords.push(id);
    }
  });

  if (withCoords.length <= 1) {
    return [...withCoords.map((x) => x.id), ...withoutCoords];
  }

  const optimizedIds = optimizeDrivingOrder(withCoords);
  return [...optimizedIds, ...withoutCoords];
}
