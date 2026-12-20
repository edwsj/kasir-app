import { describe, expect, it } from 'vitest';
import type { OrderLine } from '@/db';
import { calcTotals, lineTotal, type TotalsInput } from './calc';

const line = (price: number, qty: number, lineDiscount: OrderLine['lineDiscount'] = null) =>
  ({ price, qty, lineDiscount }) as OrderLine;
const input = (patch: Partial<TotalsInput> = {}): TotalsInput => ({
  items: [line(25_000, 2), line(8_000, 1)],
  discount: null,
  serviceRate: 0,
  taxRate: 0,
  taxInclusive: false,
  rounding: { step: 0, mode: 'nearest' },
  ...patch,
});

describe('calcTotals', () => {
  it('order kosong = 0', () => {
    expect(calcTotals(input({ items: [], taxRate: 10, serviceRate: 5 })).grandTotal).toBe(0);
  });

  it('urutan: diskon → service → pajak → pembulatan', () => {
    const result = calcTotals(
      input({
        discount: { type: 'percent', value: 10 },
        serviceRate: 5,
        taxRate: 10,
        rounding: { step: 500, mode: 'nearest' },
      }),
    );
    expect(result).toEqual({
      subtotal: 58_000,
      discountTotal: 5_800,
      serviceTotal: 2_610,
      taxTotal: 5_481,
      roundingTotal: 209,
      grandTotal: 60_500,
    });
  });

  it('harga termasuk pajak: pajak dikeluarkan dari harga, total tetap', () => {
    const result = calcTotals(
      input({ items: [line(110_000, 1)], taxRate: 10, taxInclusive: true }),
    );
    expect(result).toMatchObject({ taxTotal: 10_000, grandTotal: 110_000 });
  });

  it.each([
    [100, 'nearest', 58_049, 58_000],
    [100, 'nearest', 58_050, 58_100],
    [1000, 'up', 58_001, 59_000],
    [1000, 'up', 58_000, 58_000],
  ] as const)('pembulatan %i %s: %i → %i', (step, mode, price, total) => {
    const result = calcTotals(input({ items: [line(price, 1)], rounding: { step, mode } }));
    expect(result).toMatchObject({ grandTotal: total, roundingTotal: total - price });
  });

  it('diskon tidak pernah melebihi harga', () => {
    expect(lineTotal(line(10_000, 1, { type: 'amount', value: 15_000 }))).toBe(0);
    expect(calcTotals(input({ discount: { type: 'amount', value: 99_999_999 } })).grandTotal).toBe(
      0,
    );
  });

  it('tarif desimal tetap menghasilkan rupiah bulat', () => {
    const result = calcTotals(
      input({ items: [line(33_333, 1)], taxRate: 10.5, serviceRate: 2.25 }),
    );
    expect(Object.values(result).every(Number.isInteger)).toBe(true);
    expect(result).toMatchObject({ serviceTotal: 750, taxTotal: 3_579 });
  });
});
