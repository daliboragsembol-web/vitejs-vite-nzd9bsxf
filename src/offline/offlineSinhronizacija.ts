import { zacuvajVoTabela } from '../baza/supabaseBaranja';
import {
  dodadiVoOfflineRed,
  iscistiOfflineRed,
  zemiOfflineRed,
} from './offlineRed';

export async function ispratiIliZacuvajOffline(
  tabela: string,
  redovi: Record<string, unknown>[]
): Promise<{ voBaza: boolean }> {
  try {
    await zacuvajVoTabela(tabela, redovi);
    await sinhronizirajOfflineRed();
    return { voBaza: true };
  } catch {
    dodadiVoOfflineRed(tabela, redovi);
    return { voBaza: false };
  }
}

export async function sinhronizirajOfflineRed(): Promise<number> {
  const red = zemiOfflineRed();
  if (!red.length) return 0;

  const uspesniIds: string[] = [];

  for (const stavka of red) {
    try {
      await zacuvajVoTabela(stavka.tabela, stavka.redovi);
      uspesniIds.push(stavka.id);
    } catch {
      break;
    }
  }

  iscistiOfflineRed(uspesniIds);
  return uspesniIds.length;
}
