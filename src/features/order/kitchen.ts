import type { KitchenItem, OrderLine } from '@/db';

const keyOf = (i: KitchenItem) => JSON.stringify([i.name, i.note.toLowerCase(), i.printTarget]);

/** Jumlahkan item yang sama bagi dapur; harga dan diskon tidak relevan di sini. */
function combine(items: KitchenItem[]): Map<string, KitchenItem> {
  const map = new Map<string, KitchenItem>();
  for (const { name, note, printTarget, qty } of items) {
    const item = { name, note, printTarget, qty };
    const same = map.get(keyOf(item));
    if (same) same.qty += qty;
    else map.set(keyOf(item), item);
  }
  return map;
}

export const combineKitchen = (items: KitchenItem[]) => [...combine(items).values()];

/** Isi order yang perlu diketahui dapur atau bar. */
export const kitchenItems = (lines: OrderLine[]) =>
  combineKitchen(lines.filter((l) => l.printTarget !== 'none'));

export interface KitchenChanges {
  added: KitchenItem[];
  cancelled: KitchenItem[];
}

/**
 * Selisih isi order dengan yang sudah dikirim ke dapur. Catatan yang diubah setelah dicetak muncul
 * sebagai batal + item baru, karena dapur memegang catatan yang lama.
 */
export function kitchenChanges(lines: OrderLine[], sent: KitchenItem[]): KitchenChanges {
  const now = combine(kitchenItems(lines));
  const before = combine(sent);
  const minus = (a: Map<string, KitchenItem>, b: Map<string, KitchenItem>) =>
    [...a]
      .map(([key, item]) => ({ ...item, qty: item.qty - (b.get(key)?.qty ?? 0) }))
      .filter((item) => item.qty > 0);
  return { added: minus(now, before), cancelled: minus(before, now) };
}

export const countChanges = ({ added, cancelled }: KitchenChanges) =>
  [...added, ...cancelled].reduce((sum, i) => sum + i.qty, 0);
