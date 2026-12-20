import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { loadCatalog } from '@/features/settings/menu/menuRepo';
import { decodeCsv, exportMenuCsv, parseMenuCsv, parsePrice, templateMenuCsv } from './menuCsv';
import { applyImport, buildImportPlan, type ImportMode } from './menuImport';

const HEADER = 'kode;kategori;sub_kategori;nama_menu;harga;aktif\r\n';
const planOf = async (csv: string, mode: ImportMode = 'merge') =>
  buildImportPlan(parseMenuCsv(csv), await loadCatalog(), mode);

describe('baca CSV', () => {
  it.each([
    ['25000', 25000],
    ['25.000', 25000],
    ['Rp 25.000', 25000],
    ['Rp. 1.250.000', 1250000],
    ['25,000', 25000],
    ['25.000,00', 25000],
    ['25000.00', 25000],
    ['0', 0],
    ['25.5', null],
    ['2.50.000', null],
    ['-5000', null],
    ['gratis', null],
  ])('harga %s → %s', (text, price) => {
    expect(parsePrice(text)).toBe(price);
  });

  it.each([';', ',', '\t'])('mengenali pemisah %j', (d) => {
    const csv = `${HEADER}A1;Makanan;Nasi;Nasi Uduk;25.000;1\r\n`.replaceAll(';', d);
    expect(parseMenuCsv(csv).rows).toMatchObject([{ code: 'A1', name: 'Nasi Uduk', price: 25000 }]);
  });

  it('menerima judul kolom spreadsheet toko tanpa kolom kode dan aktif', () => {
    const csv = 'KATEGORI,SUBKATEGORI,MENU,HARGA\nMAKANAN,NASI,NASI UDUK,"17,000"\n';
    expect(parseMenuCsv(csv).rows).toMatchObject([
      { category: 'MAKANAN', name: 'NASI UDUK', price: 17000, active: undefined },
    ]);
  });

  it('menjelaskan baris yang salah dengan nomor baris di file', () => {
    const csv = `sep=;\r\n${HEADER}\r\nA1;;Nasi;;abc;9\r\nA2;Makanan;Nasi;Nasi Uduk;1000;1\r\n;;;;;\r\n`;
    const { rows, errors } = parseMenuCsv(csv);
    expect(rows).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ line: 4, label: 'A1' });
    for (const part of ['nama menu kosong', 'kategori kosong', '"abc"', 'aktif']) {
      expect(errors[0]?.reason).toContain(part);
    }
  });

  it('menolak file tanpa kolom wajib dan file Excel asli', () => {
    expect(() => parseMenuCsv('nama_menu;harga\r\nTeh;1000')).toThrow('kategori');
    expect(() => parseMenuCsv('')).toThrow('kosong');
    expect(() => decodeCsv(new Uint8Array([0x50, 0x4b, 3, 4]).buffer)).toThrow('.xlsx');
  });

  it('membaca file Windows-1252 dari Excel lama', () => {
    expect(decodeCsv(new Uint8Array([0x43, 0x61, 0x66, 0xe9]).buffer)).toBe('Café');
  });

  it('template bisa diimpor tanpa error', () => {
    expect(parseMenuCsv(templateMenuCsv())).toMatchObject({ errors: [], rows: { length: 4 } });
  });
});

describe('import menu', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('export lalu import tanpa diubah = tidak ada perubahan', async () => {
    await db.menuItems.update(1, { name: 'Nasi "Spesial"; pedas' });
    const plan = await planOf(exportMenuCsv(await loadCatalog()), 'replace');
    expect(plan).toMatchObject({
      added: [],
      priceChanged: [],
      otherChanged: [],
      removed: [],
      errors: [],
    });
    expect(plan.unchanged).toHaveLength(15);
  });

  it('mengubah harga 50 menu sekaligus tanpa menyentuh data lain', async () => {
    const extra = Array.from({ length: 50 }, (_, i) => `X${i};Baru;Sub;Menu ${i};${1000 + i};1`);
    await applyImport(parseMenuCsv(HEADER + extra.join('\r\n')), 'merge');
    await db.menuItems.where('code').equals('X0').modify({ isFavorite: true });
    const before = await db.menuItems.toArray();

    const csv = exportMenuCsv(await loadCatalog()).replace(/^(X\d+;.*;)(\d+)(;1)$/gm, '$17.500$3');
    const plan = await planOf(csv);
    expect(plan.priceChanged).toHaveLength(50);
    expect(plan.unchanged).toHaveLength(15);
    expect(plan.priceChanged[0]).toMatchObject({ existing: { price: 1000 }, row: { price: 7500 } });

    await applyImport(parseMenuCsv(csv), 'merge');
    expect(await db.menuItems.toArray()).toEqual(
      before.map((m) => (m.code.startsWith('X') ? { ...m, price: 7500 } : m)),
    );
  });

  it('mencocokkan lewat kode, atau lewat nama bila kode kosong', async () => {
    const plan = await planOf(
      `${HEADER}mkn001;Makanan;Nasi;Nasi Goreng Istimewa;25000;1\r\n;MINUMAN;teh;TEH MANIS;9000;\r\n`,
    );
    expect(plan.added).toHaveLength(0);
    expect(plan.otherChanged[0]?.otherChanges).toEqual([
      'nama: Nasi Goreng Spesial → Nasi Goreng Istimewa',
    ]);
    expect(plan.priceChanged[0]?.existing?.name).toBe('Teh Manis');
  });

  it('mengganti kode, bukan membuat menu kembar, bila nama menunya sama', async () => {
    const csv = `${HEADER}TEH01;Minuman;Teh;Teh Manis;8000;1\r\n`;
    await applyImport(parseMenuCsv(csv), 'merge');
    const items = await db.menuItems.filter((m) => m.name === 'Teh Manis').toArray();
    expect(items.map((m) => m.code)).toEqual(['TEH01']);
  });

  it('membuat kategori, sub kategori, dan kode yang belum ada', async () => {
    const csv = `${HEADER};Minuman Segar;Jus;Jus Jeruk;18000;\r\n;minuman segar;JUS;Jus Mangga;18000;0\r\n`;
    expect((await planOf(csv)).newCategories).toEqual(['Minuman Segar']);
    await applyImport(parseMenuCsv(csv), 'merge');
    const category = await db.categories.where('sortOrder').equals(4).first();
    expect(category).toMatchObject({ name: 'Minuman Segar', printTarget: 'bar' });
    const items = await db.menuItems.where('categoryId').equals(category!.id).toArray();
    expect(new Set(items.map((m) => m.subcategoryId)).size).toBe(1);
    expect(items.map((m) => [m.code, m.active])).toEqual([
      ['MNM006', true],
      ['MNM007', false],
    ]);
  });

  it('menandai baris kembar di dalam file', async () => {
    const plan = await planOf(`${HEADER}A1;M;S;Satu;1;1\r\nA1;M;S;Dua;1;1\r\nA2;M;S;satu;1;1\r\n`);
    expect(plan.added).toHaveLength(1);
    expect(plan.errors.map((e) => e.line)).toEqual([3, 4]);
  });

  it('ganti semua: hapus menu lain dan kategori yang jadi kosong, urutan ikut file', async () => {
    const csv = `${HEADER}B1;Minuman;Teh;Teh Tarik;12000;1\r\nMNM004;Minuman;Teh;Teh Manis;8000;1\r\n`;
    expect((await planOf(csv, 'replace')).removed).toHaveLength(14);
    await applyImport(parseMenuCsv(csv), 'replace');
    const catalog = await loadCatalog();
    expect(catalog.menuItems.map((m) => m.name)).toEqual(['Teh Tarik', 'Teh Manis']);
    expect(catalog.menuItems[1]?.id).toBe(9);
    expect(catalog.categories.map((c) => c.name)).toEqual(['Minuman']);
    expect(catalog.subcategories.map((s) => s.name)).toEqual(['Teh']);
  });

  it('ganti semua: urutan kategori mengikuti file', async () => {
    const csv = `${HEADER}N1;Nasi;Campur;Nasi Uduk;1;1\r\nM1;Minuman;Teh;Teh Tarik;1;1\r\nM2;Minuman;Kopi;Kopi Tubruk;1;1\r\n`;
    await applyImport(parseMenuCsv(csv), 'replace');
    const { categories, subcategories } = await loadCatalog();
    expect(categories.map((c) => c.name)).toEqual(['Nasi', 'Minuman']);
    expect(subcategories.map((s) => s.name)).toEqual(['Campur', 'Teh', 'Kopi']);
  });

  it('ganti semua ditolak bila ada baris error, dan tidak mengubah apa pun', async () => {
    const csv = `${HEADER}B1;Minuman;Teh;Teh Tarik;12000;1\r\nB2;Minuman;Teh;Teh Tawar;abc;1\r\n`;
    await expect(applyImport(parseMenuCsv(csv), 'replace')).rejects.toThrow('Perbaiki');
    expect(await db.menuItems.count()).toBe(15);
  });
});
