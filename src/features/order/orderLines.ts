import type { OrderLine, PrintTarget } from '@/db';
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
  const index = lines.findIndex((l) => lineKey(l) === lineKey(line));
  if (index < 0) return [...lines, line];
  return lines.map((l, i) =>
    i === index
      ? {
          ...l,
          qty: l.qty + line.qty,
          kitchenPrintedQty: l.kitchenPrintedQty + line.kitchenPrintedQty,
        }
      : l,
  );
}

export function addItem(lines: OrderLine[], item: NewItem): OrderLine[] {
  return putLine(lines, {
    ...item,
    lineId: crypto.randomUUID(),
    name: cleanText(item.name),
    note: cleanText(item.note),
    isManual: item.menuItemId === null,
    kitchenPrintedQty: 0,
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
    const restPrinted = Math.min(line.kitchenPrintedQty, rest);
    const kept = { ...line, qty: rest, kitchenPrintedQty: restPrinted };
    return putLine(
      lines.map((l) => (l === line ? kept : l)),
      {
        ...line,
        lineId: crypto.randomUUID(),
        note: clean,
        qty: portions,
        kitchenPrintedQty: line.kitchenPrintedQty - restPrinted,
      },
    );
  }

  const changed = { ...line, note: clean };
  const others = lines.filter((l) => l !== line);
  return others.some((l) => lineKey(l) === lineKey(changed))
    ? putLine(others, changed)
    : lines.map((l) => (l === line ? changed : l));
}

export const mergeLines = (target: OrderLine[], source: OrderLine[]) =>
  source.reduce(putLine, target);
