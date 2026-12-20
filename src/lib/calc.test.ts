import { describe, expect, it } from 'vitest';
import type { OrderLine } from '@/db';
import {
  calcTotals,
  equalShares,
  itemsShare,
  lineTotal,
  unpaidPortions,
  type TotalsInput,
} from './calc';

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

/** Semua kombinasi diskon × service × pajak × termasuk pajak × pembulatan. */
const combinations = [null, { type: 'percent', value: 15 }, { type: 'amount', value: 7_500 }]
  .flatMap((discount) => [0, 5].map((serviceRate) => ({ discount, serviceRate })))
  .flatMap((c) => [0, 10, 11].map((taxRate) => ({ ...c, taxRate })))
  .flatMap((c) => [false, true].map((taxInclusive) => ({ ...c, taxInclusive })))
  .flatMap((c) =>
    ([0, 100, 500, 1000] as const).flatMap((step) =>
      (['up', 'nearest'] as const).map((mode) => ({ ...c, rounding: { step, mode } })),
    ),
  )
  .map((c) => {
    const order = {
      ...input(c as Partial<TotalsInput>),
      items: [
        { ...line(25_000, 3, { type: 'percent', value: 10 }), lineId: 'a' },
        { ...line(8_500, 2), lineId: 'b' },
        { ...line(13_333, 1, { type: 'amount', value: 1_000 }), lineId: 'c' },
      ],
    };
    return { ...order, ...calcTotals(order) };
  });

describe('kombinasi diskon + service + pajak + pembulatan + split', () => {
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

  it('total selalu sama dengan jumlah komponennya dan kelipatan pembulatan', () => {
    expect(combinations).toHaveLength(288);
    for (const o of combinations) {
      const tax = o.taxInclusive ? 0 : o.taxTotal;
      expect(o.grandTotal).toBe(
        o.subtotal - o.discountTotal + o.serviceTotal + tax + o.roundingTotal,
      );
      if (o.rounding.step) expect(o.grandTotal % o.rounding.step).toBe(0);
      if (o.rounding.mode === 'up') expect(o.roundingTotal).toBeGreaterThanOrEqual(0);
      expect(Math.abs(o.roundingTotal)).toBeLessThan(o.rounding.step || 1);
    }
  });

  it('bagi rata: jumlah bagian tepat sama dengan total, selisihnya kurang dari dua pecahan', () => {
    for (const o of combinations) {
      for (const people of [2, 3, 4, 7]) {
        const shares = equalShares(o.grandTotal, people, o.rounding.step);
        expect(shares).toHaveLength(people);
        expect(sum(shares)).toBe(o.grandTotal);
        expect(Math.min(...shares)).toBeGreaterThan(0);
        const unit = o.rounding.step || 100;
        // Total yang bukan kelipatan pecahan: orang terakhir membayar sisanya yang lebih kecil.
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThan(2 * unit);
      }
    }
  });

  it('per item: porsi dibayar satu per satu, jumlahnya tepat sama dengan total', () => {
    for (const o of combinations) {
      const order = ['a', 'b', 'a', 'c', 'b', 'a'];
      const paid: { lineId: string; qty: number }[] = [];
      let amount = 0;
      for (const lineId of order) {
        const share = itemsShare(o, paid, [{ lineId, qty: 1 }], amount);
        expect(Number.isInteger(share)).toBe(true);
        expect(share).toBeGreaterThanOrEqual(0);
        paid.push({ lineId, qty: 1 });
        amount += share;
      }
      expect(unpaidPortions(o.items, paid)).toEqual([]);
      expect(amount).toBe(o.grandTotal);
    }
  });

  it('contoh: bagi rata mengikuti pecahan tunai', () => {
    expect(equalShares(100_000, 3, 0)).toEqual([33_400, 33_300, 33_300]);
    expect(equalShares(87_000, 3, 0)).toEqual([29_000, 29_000, 29_000]);
    expect(equalShares(100_000, 3, 500)).toEqual([33_500, 33_500, 33_000]);
    expect(equalShares(150, 3, 0)).toEqual([50, 50, 50]);
  });
});
