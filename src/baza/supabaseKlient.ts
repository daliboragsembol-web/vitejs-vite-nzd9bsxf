export const SUPABASE_URL = 'https://loqpxuflisnkfmvvsyus.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_r4tC8cU6lFththNcWwNO8w_eejMa54i';

export type SupabaseFilter = Record<string, string>;

export function kreirajSupabaseZaglavja(): Record<string, string> {
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
}

export function napraviUrlZaTabela(
  tabela: string,
  parametri?: Record<string, string>
): string {
  const url = new URL(`${SUPABASE_URL}/rest/v1/${tabela}`);
  if (parametri) {
    Object.entries(parametri).forEach(([kluc, vrednost]) => {
      url.searchParams.set(kluc, vrednost);
    });
  }
  return url.toString();
}
