import React, { useState, useRef } from 'react';
import { FileSpreadsheet, Download } from 'lucide-react';
import type { NewStoreInput } from '../types/store';

interface StoreCsvImportProps {
  onImportStores: (items: NewStoreInput[]) => void;
}

function cleanCellValue(value: unknown): string {
  return String(value ?? '')
    .replace(/^"|"$/g, '')
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeTextBytes(buffer: ArrayBuffer): string {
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

  const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  const replacementCount = (utf8Text.match(/\uFFFD/g) || []).length;
  if (replacementCount > 0) {
    try {
      return new TextDecoder('windows-1251', { fatal: false }).decode(buffer);
    } catch {
      return utf8Text;
    }
  }
  return utf8Text;
}

function detectSeparator(line: string): string {
  if (line.includes('\t')) return '\t';
  if (line.includes(';')) return ';';
  return ',';
}

function isHeaderRow(cells: string[]): boolean {
  const joined = cells.map((c) => cleanCellValue(c).toLowerCase()).join(' ');
  const keywords = [
    'комерцијалист',
    'шифра',
    'име',
    'ден',
    'рута',
    'телефон',
    'локација',
    'забелешка',
    'komercijalist',
    'sifra',
    'ime',
    'den',
    'telefon',
    'lokacija',
    'zabeleska',
  ];
  const matches = keywords.filter((k) => joined.includes(k)).length;
  return matches >= 2;
}

function isPhoneValue(val: string): boolean {
  const digits = val.replace(/[^\d]/g, '');
  return digits.length >= 6 && /^[\d+\s/\-().]+$/.test(val);
}

function isLocationValue(val: string): boolean {
  return (
    /^https?:\/\//i.test(val) ||
    /maps\.app\.goo\.gl|google\.com\/maps/i.test(val) ||
    /^\s*-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+\s*$/.test(val)
  );
}

function mapSingleRow(rawCells: string[]): NewStoreInput {
  const cells = rawCells.map(cleanCellValue);

  const commercialist = cells[0] || '';
  const day = cells[1] || '';
  const code = cells[2] || '';

  let name = cells[3] || '';
  let phone = cells[4] || '';
  let location = cells[5] || '';
  let adminNote = cells[6] || '';

  // Ако полето за име е празно, а r[4] не е телефон и не е локација, земи го како име
  if (!name && phone && !isPhoneValue(phone) && !isLocationValue(phone)) {
    name = phone;
    phone = '';
  }

  // Ако во phone има линк/локација, премести го во location
  if (phone && isLocationValue(phone) && !location) {
    location = phone;
    phone = '';
  }

  // Ако во location има текст што личи на забелешка, а adminNote е празно и location не е линк/координати
  if (!location && adminNote && isLocationValue(adminNote)) {
    location = adminNote;
    adminNote = '';
  }

  return {
    commercialist,
    day,
    route: '',
    code,
    name,
    phone,
    location,
    adminNote,
  };
}

function mapRowsToStores(rows: string[][]): NewStoreInput[] {
  const nonEmptyRows = rows.filter((r) =>
    r.some((c) => cleanCellValue(c).length > 0)
  );

  if (!nonEmptyRows.length) return [];

  const hasHeader = isHeaderRow(nonEmptyRows[0]);
  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;

  return dataRows
    .map(mapSingleRow)
    .filter((x) => x.code || x.name || x.location || x.commercialist || x.day);
}

function parseCsvText(text: string): NewStoreInput[] {
  const cleaned = text
    .replace(/^\uFEFF/, '')
    .replace(/[\u00A0\u200B-\u200D]/g, ' ');
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim().length > 0);
  if (!lines.length) return [];

  const sep = detectSeparator(lines[0]);
  const rows = lines.map((l) => l.split(sep));
  return mapRowsToStores(rows);
}

function downloadTemplate() {
  const csv =
    '\uFEFFКомерцијалист;Ден;Шифра на Дуќан;Име;Телефон;Локација;Забелешка\n' +
    'Tanja;Petok;1492;Адем Компани;070/381-784;https://maps.app.goo.gl/F2eWyWEZowcVUwKt7;\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ag_sembol_dukanni_sablon.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export default function StoreCsvImport({
  onImportStores,
}: StoreCsvImportProps) {
  const [csvText, setCsvText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function handleImport() {
    const parsed = parseCsvText(csvText);
    if (!parsed.length) {
      setStatusMsg('Нема валидни редови за увоз.');
      return;
    }
    onImportStores(parsed);
    setStatusMsg(`Увезени се ${parsed.length} дуќани.`);
    setCsvText('');
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const buf = await file.arrayBuffer();
    const text = decodeTextBytes(buf);
    setCsvText(text);
    const parsed = parseCsvText(text);
    if (parsed.length) {
      onImportStores(parsed);
      setStatusMsg(`Увезени се ${parsed.length} дуќани од фајл.`);
    } else {
      setStatusMsg('Фајлот не содржи валидни редови.');
    }
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          Внесување дуќани — Копирај од Excel / CSV
        </h3>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={downloadTemplate}
            className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Симни CSV шаблон
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            Одбери CSV фајл
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      </div>

      <p className="text-xs text-slate-600">
        Редослед на колони при копирање од Excel:{' '}
        <strong>
          Комерцијалист | Ден | Шифра на Дуќан | Име | Телефон | Локација |
          Забелешка
        </strong>
      </p>

      <textarea
        rows={5}
        value={csvText}
        onChange={(e) => setCsvText(e.target.value)}
        placeholder={
          'Залепи тука (Ctrl + V) редови копирани директно од Excel...'
        }
        className="w-full rounded-xl border border-slate-300 p-3 text-xs font-mono bg-slate-50"
      />

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-slate-700">{statusMsg}</span>
        <button
          type="button"
          onClick={handleImport}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold"
        >
          Увези редови
        </button>
      </div>
    </div>
  );
}
