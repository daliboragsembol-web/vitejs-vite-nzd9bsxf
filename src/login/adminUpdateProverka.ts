import { zemiOdTabela } from '../baza/supabaseBaranja';

export interface SostojbaAdminUpdate {
  firmaId: string;
  potrebenToken: string;
  potvrdenToken: string;
  imaNovUpdate: boolean;
  poraka: string;
}

interface RedKompanija {
  id: string;
  required_update_token?: string | null;
}

const KLUC_POTVRDEN_TOKEN = 'ag_sembol_admin_potvrden_update_token_v1';

export function zemiPotvrdenUpdateToken(firmaId: string): string {
  try {
    return localStorage.getItem(`${KLUC_POTVRDEN_TOKEN}_${firmaId}`) || '';
  } catch {
    return '';
  }
}

export function potvrdiAdminUpdateToken(firmaId: string, token: string): void {
  try {
    localStorage.setItem(
      `${KLUC_POTVRDEN_TOKEN}_${firmaId}`,
      token.trim()
    );
  } catch {
    // игнорирај грешки со локална меморија
  }
}

export async function proveriAdminUpdate(
  firmaId = 'ag-sembol'
): Promise<SostojbaAdminUpdate> {
  const potvrdenToken = zemiPotvrdenUpdateToken(firmaId);

  try {
    const firmi = await zemiOdTabela<RedKompanija>('companies', {
      id: `eq.${firmaId}`,
    });
    const potrebenToken = (firmi[0]?.required_update_token || '').trim();

    if (!potrebenToken) {
      return {
        firmaId,
        potrebenToken: '',
        potvrdenToken,
        imaNovUpdate: false,
        poraka: 'Нема зададен посебен токен за ажурирање.',
      };
    }

    const imaNovUpdate = potrebenToken !== potvrdenToken;
    return {
      firmaId,
      potrebenToken,
      potvrdenToken,
      imaNovUpdate,
      poraka: imaNovUpdate
        ? `Потребно е ажурирање (токен: ${potrebenToken}). Потврди update пред или веднаш по најава.`
        : 'Верзијата за ажурирање е потврдена.',
    };
  } catch {
    return {
      firmaId,
      potrebenToken: '',
      potvrdenToken,
      imaNovUpdate: false,
      poraka: 'Не можеше да се провери статусот за ажурирање (провери интернет конекција).',
    };
  }
}
