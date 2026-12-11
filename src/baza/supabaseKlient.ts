export const SUPABASE_URL = 'https://loqpxuflisnkfmvvsyus.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxvcXB4dWZsaXNua2ZtdnZzeXVzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5ODYyMzQsImV4cCI6MjExMjU2MjIzNH0.pMgmo0r2tZyGmuLmqZzCNE5EUcWX8CZEb3StCOOM32g';

export type SupabaseFilter = Record<string, string>;

export function kreirajSupabaseZaglavja(): Record<string, string> {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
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
