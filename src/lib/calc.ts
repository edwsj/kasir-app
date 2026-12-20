import type { Discount, LinePortion, Order, OrderLine } from '@/db';

/** Semua hasil integer rupiah. Persen boleh dua desimal (mis. 10,5). */
const percentOf = (amount: number, rate: number) =>
  Math.round((amount * Math.round(rate * 100)) / 10_000);

export function discountOf(amount: number, discount: Discount | null): number {
  if (!discount) return 0;
  const value =
    discount.type === 'percent' ? percentOf(amount, discount.value) : Math.round(discount.value);
  return Math.min(Math.max(value, 0), amount);
}

/** Harga satu baris setelah diskon per item. */
export function lineTotal(line: Pick<OrderLine, 'price' | 'qty' | 'lineDiscount'>): number {
  const gross = line.price * line.qty;
  return gross - discountOf(gross, line.lineDiscount);
}

export type TotalsInput = Pick<
  Order,
  'items' | 'discount' | 'serviceRate' | 'taxRate' | 'taxInclusive' | 'rounding'
>;

export type Totals = Pick<
  Order,
  'subtotal' | 'discountTotal' | 'serviceTotal' | 'taxTotal' | 'roundingTotal' | 'grandTotal'
>;

/**
 * subtotal (setelah diskon per item) → diskon total → service → pajak → pembulatan.
 * Bila harga sudah termasuk pajak, taxTotal adalah bagian pajak yang terkandung di dalam
 * (subtotal setelah diskon + service) dan tidak ditambahkan lagi ke grandTotal.
 */
export function calcTotals(input: TotalsInput): Totals {
  const subtotal = input.items.reduce((sum, line) => sum + lineTotal(line), 0);
  const discountTotal = discountOf(subtotal, input.discount);
  const afterDiscount = subtotal - discountTotal;
  const serviceTotal = percentOf(afterDiscount, input.serviceRate);
  const taxBase = afterDiscount + serviceTotal;
  const rate = Math.round(input.taxRate * 100);
  const taxTotal = input.taxInclusive
    ? Math.round((taxBase * rate) / (10_000 + rate))
    : percentOf(taxBase, input.taxRate);
  const exact = taxBase + (input.taxInclusive ? 0 : taxTotal);

  const { step, mode } = input.rounding;
  const round = mode === 'up' ? Math.ceil : Math.round;
  const grandTotal = step > 0 ? round(exact / step) * step : exact;
  return {
    subtotal,
    discountTotal,
    serviceTotal,
    taxTotal,
    roundingTotal: grandTotal - exact,
    grandTotal,
  };
}

// ---------- Split bill ----------

/** Kelipatan uang yang enak dibayar tunai: mengikuti pembulatan, minimal Rp 100. */
const splitUnit = (step: number) => step || 100;

/**
 * Bagian orang berikutnya bila `remaining` dibagi rata ke `people` orang. Dihitung dari sisa, jadi
 * jumlah semua bagian selalu tepat sama dengan total.
 */
export function nextEqualShare(remaining: number, people: number, step: number): number {
  if (people <= 1) return remaining;
  const unit = remaining / people >= splitUnit(step) ? splitUnit(step) : 1;
  return Math.min(remaining, Math.ceil(remaining / people / unit) * unit);
}

export function equalShares(total: number, people: number, step: number): number[] {
  let remaining = total;
  return Array.from({ length: people }, (_, i) => {
    const share = nextEqualShare(remaining, people - i, step);
    remaining -= share;
    return share;
  });
}

type SplitOrder = Pick<Order, 'items' | 'subtotal' | 'grandTotal' | 'rounding'>;

const portionQty = (portions: LinePortion[], lineId: string) =>
  portions.reduce((sum, p) => (p.lineId === lineId ? sum + p.qty : sum), 0);

/** Porsi tiap baris yang belum dibayar. */
export const unpaidPortions = (items: OrderLine[], paid: LinePortion[]): LinePortion[] =>
  items
    .map((l) => ({ lineId: l.lineId, qty: l.qty - portionQty(paid, l.lineId) }))
    .filter((p) => p.qty > 0);

/**
 * Bagian untuk porsi yang dipilih. Diskon total, service, pajak, dan pembulatan ikut terbagi
 * sebanding nilai itemnya; pembayar terakhir melunasi sisanya supaya jumlahnya tepat.
 */
export function itemsShare(
  order: SplitOrder,
  paid: LinePortion[],
  selected: LinePortion[],
  paidAmount: number,
): number {
  const remaining = order.grandTotal - paidAmount;
  if (unpaidPortions(order.items, [...paid, ...selected]).length === 0) return remaining;
  const unit = splitUnit(order.rounding.step);
  const upTo = (portions: LinePortion[]) => {
    const value = order.items.reduce(
      (sum, l) => sum + (lineTotal(l) * portionQty(portions, l.lineId)) / l.qty,
      0,
    );
    if (order.subtotal === 0) return 0;
    return Math.round((order.grandTotal * value) / order.subtotal / unit) * unit;
  };
  return Math.min(remaining, Math.max(0, upTo([...paid, ...selected]) - upTo(paid)));
}
