export interface OfflineStavka {
  id: string;
  tabela: string;
  redovi: Record<string, unknown>[];
  kreiranoNa: number;
}

const KLUC_VO_MEMORIJA = 'ag_sembol_offline_red_v1';

export function zemiOfflineRed(): OfflineStavka[] {
  try {
    const tekst = localStorage.getItem(KLUC_VO_MEMORIJA);
    if (!tekst) return [];
    const lista = JSON.parse(tekst);
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

export function dodadiVoOfflineRed(
  tabela: string,
  redovi: Record<string, unknown>[]
): void {
  const tekovno = zemiOfflineRed();
  tekovno.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    tabela,
    redovi,
    kreiranoNa: Date.now(),
  });
  localStorage.setItem(KLUC_VO_MEMORIJA, JSON.stringify(tekovno));
}

export function iscistiOfflineRed(uspesniIds: string[]): void {
  if (!uspesniIds.length) return;
  const setIds = new Set(uspesniIds);
  const ostanati = zemiOfflineRed().filter((s) => !setIds.has(s.id));
  localStorage.setItem(KLUC_VO_MEMORIJA, JSON.stringify(ostanati));
}
