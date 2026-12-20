import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/db/defaults';
import { EscPosBuilder, toAscii, wrapText } from './escpos';
import { sampleDoc, SAMPLES } from './samples';
import { testDoc } from './templates';

const textOf = (doc: EscPosBuilder) =>
  doc.rows.flatMap((r) => (r.kind === 'text' ? [r.text.trimEnd()] : []));

describe('teks', () => {
  it('karakter non-ASCII diganti, karakter kendali dibuang', () => {
    expect(toAscii('Café × 2 – “enak” … 🍜')).toBe('Cafe x 2 - "enak" ... ?');
    expect(toAscii('a\x1b@b\tc')).toBe('a@b c');
  });

  it('dipotong per kata, kata terlalu panjang dipotong paksa', () => {
    expect(wrapText('Nasi Goreng Spesial', 12)).toEqual(['Nasi Goreng', 'Spesial']);
    expect(wrapText('2x NASI GORENG', 8, 3)).toEqual(['2x NASI', '   GOREN', '   G']);
    expect(wrapText('  menjorok', 20)).toEqual(['  menjorok']);
    expect(wrapText('', 10)).toEqual(['']);
  });
});

describe.each([32, 48])('lebar %i', (width) => {
  it('kolom kiri-kanan pas selebar kertas', () => {
    const [line] = textOf(new EscPosBuilder(width).columns('Teh Manis', '8.000'));
    expect(line).toHaveLength(width);
    expect(line).toMatch(/^Teh Manis +8\.000$/);
  });

  it('teks kiri yang panjang turun ke baris berikutnya, angka tetap di baris pertama', () => {
    const name = 'Nasi Goreng Spesial Seafood Pedas Level Lima Telur Mata Sapi';
    const lines = textOf(new EscPosBuilder(width).columns(name, '125.000'));
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[0]).toHaveLength(width);
    expect(lines[0]).toMatch(/ 125\.000$/);
    expect(lines.every((l) => l.length <= width)).toBe(true);
    expect(lines.join(' ').replace('125.000', '').replace(/\s+/g, ' ')).toBe(name);
  });

  it('huruf besar memuat separuh karakter', () => {
    const [line] = textOf(new EscPosBuilder(width).size('big').line());
    expect(line).toHaveLength(width / 2);
  });
});

it('byte ESC/POS: init, gaya hanya dikirim saat berubah, feed, dan potong', () => {
  const bytes = new EscPosBuilder(32)
    .align('center')
    .bold()
    .text('A')
    .text('B')
    .reset()
    .text('C')
    .feed(2)
    .cut()
    .build();
  expect([...bytes]).toEqual([
    ...[0x1b, 0x40, 0x1b, 0x61, 1, 0x1b, 0x45, 1, 0x41, 0x0a, 0x42, 0x0a],
    ...[0x1b, 0x61, 0, 0x1b, 0x45, 0, 0x43, 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 1],
  ]);
});

describe('template', () => {
  const settings = { ...DEFAULT_SETTINGS, storeName: 'Warung Contoh', storePhone: '0812' };

  it.each([58, 80] as const)('tidak ada baris melebihi kertas %i mm', (paperWidth) => {
    const s = { ...settings, paperWidth, splitOrderTickets: true, autoCut: true };
    for (const doc of [testDoc(s), ...SAMPLES.map((x) => sampleDoc(x.value, s))]) {
      for (const row of doc.rows) {
        if (row.kind !== 'text') continue;
        expect(row.text.length * (row.size === 'big' ? 2 : 1)).toBeLessThanOrEqual(doc.width);
      }
    }
  });

  it('tiket dapur tanpa harga; tambahan dan batal diberi label', () => {
    const first = textOf(sampleDoc('kitchen', settings)).join('\n');
    expect(first).toContain('MEJA 4');
    expect(first).toContain('2x NASI GORENG SPESIAL\n   > PEDAS\n2x TEH MANIS');
    expect(first).not.toMatch(/25\.000|TAMBAHAN|BATAL/);
    const next = textOf(sampleDoc('addition', settings)).join('\n');
    expect(next).toContain('** TAMBAHAN **');
    expect(next).toContain('BATAL: 1x TEH MANIS');
  });

  it('tiket dipisah Dapur dan Bar hanya bila diatur', () => {
    const together = textOf(sampleDoc('kitchen', settings));
    expect(together).not.toContain('BAR');
    const split = textOf(sampleDoc('kitchen', { ...settings, splitOrderTickets: true }));
    expect(split.filter((l) => l === 'MEJA 4')).toHaveLength(2);
    expect(split.indexOf('BAR')).toBeGreaterThan(split.indexOf('2x NASI GORENG SPESIAL'));
    expect(split.indexOf('2x TEH MANIS')).toBeGreaterThan(split.indexOf('BAR'));
  });

  it('tagihan BELUM LUNAS, struk LUNAS dengan kembalian dan footer', () => {
    const bill = textOf(sampleDoc('bill', settings)).join('\n');
    expect(bill).toContain('** BELUM LUNAS **');
    expect(bill).toMatch(/ {2}2 x 25\.000 +50\.000/);
    expect(bill).toMatch(/Pajak 10% +6\.600/);
    expect(bill).toMatch(/TOTAL +Rp 72\.600/);
    const receipt = textOf(sampleDoc('receipt', settings)).join('\n');
    expect(receipt).toContain('** LUNAS **');
    expect(receipt).toMatch(/Uang diterima +100\.000\nKembalian +27\.400/);
    expect(receipt).toContain('Terima kasih');
  });
});
