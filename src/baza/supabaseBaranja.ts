import {
  kreirajSupabaseZaglavja,
  napraviUrlZaTabela,
} from './supabaseKlient';

export async function zemiOdTabela<T>(
  tabela: string,
  parametri?: Record<string, string>
): Promise<T[]> {
  const url = napraviUrlZaTabela(tabela, {
    select: '*',
    ...parametri,
  });

  const odgovor = await fetch(url, {
    method: 'GET',
    headers: kreirajSupabaseZaglavja(),
    cache: 'no-store',
  });

  if (!odgovor.ok) {
    const detali = await odgovor.text().catch(() => '');
    throw new Error(
      `Грешка при читање од ${tabela} (${odgovor.status}): ${detali}`
    );
  }

  const podatoci = await odgovor.json();
  return Array.isArray(podatoci) ? podatoci : [];
}

export async function zacuvajVoTabela<T>(
  tabela: string,
  redovi: T[]
): Promise<T[]> {
  if (!redovi.length) return [];

  const url = napraviUrlZaTabela(tabela, {
    on_conflict: 'id',
  });

  const zaglavja = {
    ...kreirajSupabaseZaglavja(),
    Prefer: 'resolution=merge-duplicates,return=representation',
  };

  const odgovor = await fetch(url, {
    method: 'POST',
    headers: zaglavja,
    body: JSON.stringify(redovi),
  });

  if (!odgovor.ok) {
    const detali = await odgovor.text().catch(() => '');
    throw new Error(
      `Грешка при зачувување во ${tabela} (${odgovor.status}): ${detali}`
    );
  }

  const zacuvano = await odgovor.json();
  return Array.isArray(zacuvano) ? zacuvano : [];
}

export async function izbrisiOdTabela(
  tabela: string,
  id: string
): Promise<void> {
  const url = napraviUrlZaTabela(tabela, {
    id: `eq.${id}`,
  });

  const odgovor = await fetch(url, {
    method: 'DELETE',
    headers: kreirajSupabaseZaglavja(),
  });

  if (!odgovor.ok) {
    const detali = await odgovor.text().catch(() => '');
    throw new Error(
      `Грешка при бришење од ${tabela} (${odgovor.status}): ${detali}`
    );
  }
}
