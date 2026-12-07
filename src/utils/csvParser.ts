import { StoreDraft } from '../types/store';

export function buildMapsHref(location: string): string {
  const trimmed = location.trim();
  if (!trimmed) return '#';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return (
    'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent(trimmed)
  );
}

export function cleanPhoneHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? 'tel:' + cleaned : '#';
}

function cleanCell(value: unknown): string {
  return String(value ?? '')
    .replace(/^"|"$/g, '')
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le', { fatal: false }).decode(
      buffer.slice(2)
    );
  }

  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = new Uint8Array(bytes.length - 2);
    for (let i = 2; i < bytes.length - 1; i += 2) {
      swapped[i - 2] = bytes[i + 1];
      swapped[i - 1] = bytes[i];
    }
    return new TextDecoder('utf-16le', { fatal: false }).decode(swapped);
  }

  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  if ((utf8.match(/\uFFFD/g) || []).length > 0) {
    try {
      return new TextDecoder('windows-1251', { fatal: false }).decode(buffer);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

export function parseCsvText(text: string): StoreDraft[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim().length > 0);

  if (!lines.length) return [];

  const firstLine = lines[0];
  const sep = firstLine.includes('\t')
    ? '\t'
    : firstLine.includes(';')
    ? ';'
    : ',';

  const rows = lines.map((l) => l.split(sep).map(cleanCell));

  const headerText = rows[0].map((c) => c.toLowerCase()).join(' ');
  const headerMatches = [
    'комерцијалист',
    'ден',
    'шифра',
    'име',
    'телефон',
    'тел',
    'локација',
    'забелешка',
  ].filter((k) => headerText.includes(k)).length;

  const hasHeader = headerMatches >= 2;
  const dataRows = hasHeader ? rows.slice(1) : rows;

  return dataRows
    .map((r) => {
      const commercialist = r[0] || '';
      const day = r[1] || '';
      const code = r[2] || '';
      const name = r[3] || '';
      const phone = r[4] || '';
      const location = r[5] || '';
      const adminNote = r[6] || '';

      return {
        commercialist,
        day,
        route: commercialist || day || 'Општа рута',
        code,
        name,
        phone,
        location,
        adminNote,
      } as StoreDraft;
    })
    .filter((x) => x.code || x.name || x.location || x.commercialist || x.day);
}

export async function parseCsvFile(file: File): Promise<StoreDraft[]> {
  const buffer = await file.arrayBuffer();
  const text = decodeBuffer(buffer);
  return parseCsvText(text);
}

export function downloadTemplateCsv(): void {
  const csv =
    '\uFEFFКомерцијалист;Ден;Шифра на Дуќан;Име;Телефон;Локација;Забелешка\n' +
    'Tanja;Petok;1492;Адем Компани;070/381-784;https://maps.app.goo.gl/F2eWyWEZowcVUwKt7;\n';

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ag_sembol_sablon_7_koloni.csv';
  a.click();
  URL.revokeObjectURL(url);
}
