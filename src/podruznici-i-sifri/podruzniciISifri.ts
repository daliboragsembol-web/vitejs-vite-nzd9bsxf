import type { StoreRecord } from '../types/store';

export function normalizeCodeKey(code: unknown): string {
  return String(code || '').trim().toLowerCase();
}

export function buildStoresCountByCode(
  stores: StoreRecord[]
): Map<string, number> {
  const map = new Map<string, number>();
  stores.forEach((s: any) => {
    const key = normalizeCodeKey(s?.code);
    if (!key) return;
    map.set(key, (map.get(key) || 0) + 1);
  });
  return map;
}

export interface SearchBranchesResult {
  matches: StoreRecord[];
  hasMultipleSameCode: boolean;
  matchedCodeLabel: string;
}

export function searchStoresWithBranches(
  stores: StoreRecord[],
  rawQuery: string,
  limit = 25
): SearchBranchesResult {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return {
      matches: [],
      hasMultipleSameCode: false,
      matchedCodeLabel: '',
    };
  }

  const exactCodeMatches = stores.filter(
    (s: any) => normalizeCodeKey(s?.code) === q
  );

  if (exactCodeMatches.length > 1) {
    const sorted = [...exactCodeMatches].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''))
    );
    return {
      matches: sorted.slice(0, limit),
      hasMultipleSameCode: true,
      matchedCodeLabel: String(exactCodeMatches[0]?.code || q).trim(),
    };
  }

  const generalMatches = stores.filter(
    (s: any) =>
      normalizeCodeKey(s?.code).includes(q) ||
      String(s?.name || '')
        .toLowerCase()
        .includes(q)
  );

  return {
    matches: generalMatches.slice(0, limit),
    hasMultipleSameCode: false,
    matchedCodeLabel: '',
  };
}
