import { sortMenu, type Catalog } from '@/features/settings/menu/menuRepo';
import { UserError } from '@/lib/errors';
import { cleanText } from '@/lib/text';

const BOM = '\ufeff';
const HEADER = ['kode', 'kategori', 'sub_kategori', 'nama_menu', 'harga', 'aktif'] as const;
type Column = (typeof HEADER)[number];

const REQUIRED: Column[] = ['kategori', 'sub_kategori', 'nama_menu', 'harga'];
const ALIASES: Record<string, Column> = {
  subkategori: 'sub_kategori',
  menu: 'nama_menu',
  nama: 'nama_menu',
};

export interface MenuRow {
  /** Nomor baris di file, untuk pesan kesalahan. */
  line: number;
  code: string;
  category: string;
  subcategory: string;
  name: string;
  price: number;
  /** undefined bila kosong: menu lama tidak diubah, menu baru dianggap aktif. */
  active: boolean | undefined;
}

export interface RowError {
  line: number;
  label: string;
  reason: string;
}

export interface ParsedMenu {
  rows: MenuRow[];
  errors: RowError[];
}

// ---------- Tulis ----------

const quote = (value: string) =>
  /[";,\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

const toCsv = (rows: (string | number)[][]) =>
  BOM + [HEADER, ...rows].map((r) => r.map((v) => quote(String(v))).join(';') + '\r\n').join('');

export function exportMenuCsv(catalog: Catalog): string {
  const categoryName = new Map(catalog.categories.map((c) => [c.id, c.name]));
  const subName = new Map(catalog.subcategories.map((s) => [s.id, s.name]));
  return toCsv(
    sortMenu(catalog).map((m) => [
      m.code,
      categoryName.get(m.categoryId) ?? '',
      m.subcategoryId === null ? '' : (subName.get(m.subcategoryId) ?? ''),
      m.name,
      m.price,
      m.active ? 1 : 0,
    ]),
  );
}

export const templateMenuCsv = () =>
  toCsv([
    ['MKN001', 'Makanan', 'Nasi', 'Nasi Goreng Spesial', 25000, 1],
    ['MKN002', 'Makanan', 'Mie', 'Mie Goreng Jawa', 22000, 1],
    ['MNM001', 'Minuman', 'Kopi', 'Es Kopi Susu', 18000, 1],
    ['MNM002', 'Minuman', 'Teh', 'Teh Manis', 8000, 0],
  ]);

// ---------- Baca ----------

/** Excel versi lama menyimpan CSV sebagai Windows-1252, bukan UTF-8. */
export function decodeCsv(bytes: ArrayBuffer): string {
  const head = new Uint8Array(bytes);
  if (head[0] === 0x50 && head[1] === 0x4b) {
    throw new UserError('Ini file Excel (.xlsx). Simpan dulu sebagai CSV, lalu pilih lagi.');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function detectDelimiter(headerLine: string): string {
  const count = (d: string) => headerLine.split(d).length;
  return [';', ',', '\t'].reduce((best, d) => (count(d) > count(best) ? d : best));
}

function splitRecords(text: string, delimiter: string) {
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRecord = () => {
    cells.push(cell);
    records.push({ line: startLine, cells });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === '\n') line += 1;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delimiter) {
      cells.push(cell);
      cell = '';
    } else if (ch === '\n') {
      endRecord();
      startLine = line;
    } else cell += ch;
  }
  if (cell !== '' || cells.length > 0) endRecord();
  return records;
}

/** "25000", "25.000", "Rp 25.000", "25,000", "25.000,00" → 25000. null bila tidak terbaca. */
export function parsePrice(text: string): number | null {
  const value = text.replace(/^\s*rp\.?/i, '').replace(/\s/g, '');
  const match =
    /^(\d+)(?:[.,]0{1,2})?$/.exec(value) ??
    /^(\d{1,3}(?:\.\d{3})+)(?:,0{1,2})?$/.exec(value) ??
    /^(\d{1,3}(?:,\d{3})+)(?:\.0{1,2})?$/.exec(value);
  if (!match?.[1]) return null;
  const price = Number(match[1].replace(/[.,]/g, ''));
  return price <= 999_999_999 ? price : null;
}

function parseActive(text: string): boolean | undefined | null {
  const value = text.toLowerCase();
  if (!value) return undefined;
  if (['1', 'ya', 'y', 'true', 'aktif'].includes(value)) return true;
  if (['0', 'tidak', 't', 'false', 'nonaktif', 'habis'].includes(value)) return false;
  return null;
}

export function parseMenuCsv(source: string): ParsedMenu {
  const text = source.replace(BOM, '').replace(/\r\n?/g, '\n');
  // Baris kosong dan baris "sep=;" buatan Excel dilewati tanpa menggeser nomor baris.
  const headerLine = text.split('\n').find((l) => l.trim() && !/^sep=/i.test(l)) ?? '';
  const records = splitRecords(text, detectDelimiter(headerLine)).filter(
    (r) => r.cells.some((c) => c.trim()) && !/^sep=/i.test(r.cells[0] ?? ''),
  );
  const [header, ...body] = records;
  if (!header) throw new UserError('File kosong.');

  const columns = new Map<Column, number>();
  header.cells.forEach((cell, i) => {
    const key = cell
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const column = ALIASES[key] ?? HEADER.find((h) => h === key);
    if (column && !columns.has(column)) columns.set(column, i);
  });
  const missing = REQUIRED.filter((c) => !columns.has(c));
  if (missing.length > 0) {
    throw new UserError(
      `Kolom ${missing.join(', ')} tidak ditemukan. Baris pertama harus judul kolom seperti di template.`,
    );
  }
  if (body.length === 0) throw new UserError('File hanya berisi judul kolom, belum ada menu.');

  const rows: MenuRow[] = [];
  const errors: RowError[] = [];
  for (const { line, cells } of body) {
    const get = (column: Column) => cleanText(cells[columns.get(column) ?? -1] ?? '');
    const name = get('nama_menu');
    const category = get('kategori');
    const priceText = get('harga');
    const price = parsePrice(priceText);
    const active = parseActive(get('aktif'));

    const reasons: string[] = [];
    if (!name) reasons.push('nama menu kosong');
    if (!category) reasons.push('kategori kosong');
    if (!priceText) reasons.push('harga kosong');
    else if (price === null) reasons.push(`harga "${priceText}" tidak bisa dibaca`);
    if (active === null) reasons.push(`aktif harus 1 atau 0, bukan "${get('aktif')}"`);

    if (reasons.length > 0 || price === null || active === null) {
      errors.push({
        line,
        label: name || get('kode') || '(tanpa nama)',
        reason: reasons.join('; '),
      });
    } else {
      const code = get('kode').toUpperCase();
      rows.push({ line, code, category, subcategory: get('sub_kategori'), name, price, active });
    }
  }
  return { rows, errors };
}
