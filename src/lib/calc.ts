import type { Discount, Order, OrderLine } from '@/db';

/** Semua hasil integer rupiah. Persen boleh dua desimal (mis. 10,5). */
const percentOf = (amount: number, rate: number) =>
  Math.round((amount * Math.round(rate * 100)) / 10_000);

function discountOf(amount: number, discount: Discount | null): number {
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
