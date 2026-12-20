import type { Discount, OrderLine, PrintTarget } from '@/db';
import { cleanText } from '@/lib/text';

export interface NewItem {
  menuItemId: number | null;
  name: string;
  price: number;
  qty: number;
  note: string;
  printTarget: PrintTarget;
}

export const countItems = (lines: OrderLine[]) => lines.reduce((sum, l) => sum + l.qty, 0);

/** Baris yang boleh disatukan: item, harga, catatan, tujuan cetak, dan diskonnya sama. */
const lineKey = (l: OrderLine) =>
  JSON.stringify([
    l.menuItemId,
    l.name,
    l.price,
    l.note.toLowerCase(),
    l.isManual,
    l.printTarget,
    l.lineDiscount,
  ]);

/** Satukan `line` ke baris yang sama bila ada, kalau tidak tambahkan di akhir. */
function putLine(lines: OrderLine[], line: OrderLine): OrderLine[] {
  // Diskon nominal berlaku untuk satu baris; menyatukan dua baris akan menghilangkan salah satunya.
  const index =
    line.lineDiscount?.type === 'amount'
      ? -1
      : lines.findIndex((l) => lineKey(l) === lineKey(line));
  if (index < 0) return [...lines, line];
  return lines.map((l, i) => (i === index ? { ...l, qty: l.qty + line.qty } : l));
}

export function addItem(lines: OrderLine[], item: NewItem): OrderLine[] {
  return putLine(lines, {
    ...item,
    lineId: crypto.randomUUID(),
    name: cleanText(item.name),
    note: cleanText(item.note),
    isManual: item.menuItemId === null,
    lineDiscount: null,
  });
}

/** Ubah jumlah; baris hilang bila jumlahnya menjadi 0. */
export function changeQty(lines: OrderLine[], lineId: string, delta: number): OrderLine[] {
  return lines
    .map((l) => (l.lineId === lineId ? { ...l, qty: l.qty + delta } : l))
    .filter((l) => l.qty > 0);
}

/**
 * Ganti catatan untuk seluruh baris, atau untuk `portions` porsi saja (sisanya tetap di baris
 * lama). Baris yang menjadi sama dengan baris lain disatukan.
 */
export function setNote(
  lines: OrderLine[],
  lineId: string,
  note: string,
  portions?: number,
): OrderLine[] {
  const index = lines.findIndex((l) => l.lineId === lineId);
  const line = lines[index];
  const clean = cleanText(note);
  if (!line || line.note === clean) return lines;

  if (portions !== undefined && portions < line.qty) {
    const rest = line.qty - portions;
    const kept = { ...line, qty: rest };
    return putLine(
      lines.map((l) => (l === line ? kept : l)),
      {
        ...line,
        lineId: crypto.randomUUID(),
        note: clean,
        qty: portions,
        // Diskon nominal tinggal di baris asal, jangan sampai terhitung dua kali.
        lineDiscount: line.lineDiscount?.type === 'amount' ? null : line.lineDiscount,
      },
    );
  }

  const changed = { ...line, note: clean };
  const others = lines.filter((l) => l !== line);
  return others.some((l) => lineKey(l) === lineKey(changed))
    ? putLine(others, changed)
    : lines.map((l) => (l === line ? changed : l));
}

export const setLineDiscount = (lines: OrderLine[], lineId: string, discount: Discount | null) =>
  lines.map((l) => (l.lineId === lineId ? { ...l, lineDiscount: discount } : l));

export const mergeLines = (target: OrderLine[], source: OrderLine[]) =>
  source.reduce(putLine, target);
