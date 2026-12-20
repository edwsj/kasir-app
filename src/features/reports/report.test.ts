import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getSettings, setSetting } from '@/db';
import type { NewItem } from '@/features/order/orderLines';
import {
  addToOrder,
  createTakeAway,
  mergeOrder,
  setDiscount,
  updateOrderInfo,
  voidOrder,
  type OrderRef,
} from '@/features/order/orderRepo';
import { payOrder, shareInfo, type Share } from '@/features/payment/paymentRepo';
import {
  countByStatus,
  filterTransactions,
  loadTransactions,
  statusLabel,
} from '@/features/transactions/transactions';
import { describeRange, resolveRange, TODAY, type RangeKey } from '@/lib/dateRange';
import { loadReport } from './report';
import { recapDoc, reportCsv, reportFilename } from './reportExport';
import { compactRupiah, niceMax } from './scale';

const item = (menuItemId: number | null, name: string, price: number, qty = 1): NewItem => ({
  menuItemId,
  name,
  price,
  qty,
  note: '',
  printTarget: 'kitchen',
});

async function pay(orderId: number, method: 'cash' | 'qris', share: Share = { mode: 'full' }) {
  const order = (await db.orders.get(orderId))!;
  const payments = await db.payments.where('orderId').equals(orderId).toArray();
  const { amount } = shareInfo(order, payments, share);
  const cashReceived = method === 'cash' ? amount : undefined;
  const expected = { amount, paidAmount: order.paidAmount };
  return payOrder({ orderId, share, method, cashReceived, expected });
}

const day = (key: RangeKey, today = '20261220') => resolveRange({ ...TODAY, key }, today);
const at = (d: number, h: number) => vi.setSystemTime(new Date(2026, 11, d, h, 30));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(20, 12);
  await db.delete();
  await db.open();
});
afterEach(() => vi.useRealTimers());

describe('rentang tanggal', () => {
  it.each<[RangeKey, string]>([
    ['today', '01/03/2026'],
    ['yesterday', '28/02/2026'],
    ['7d', '23/02/2026 - 01/03/2026'],
    ['month', '01/03/2026 - 31/03/2026'],
    ['lastMonth', '01/02/2026 - 28/02/2026'],
  ])('%s', (key, expected) => {
    expect(describeRange(day(key, '20260301'))).toBe(expected);
  });

  it('tanggal custom yang terbalik tetap benar, dan hari terakhir ikut', () => {
    const r = resolveRange({ key: 'custom', from: '2026-12-20', to: '2026-12-18' }, '20261220');
    expect(describeRange(r)).toBe('18/12/2026 - 20/12/2026');
    expect(r.end).toBe(new Date(2026, 11, 21).getTime());
  });
});

/** Tiga transaksi lunas, satu batal, satu digabung, satu dibayar sebagian. */
async function scenario() {
  await setSetting('serviceEnabled', true);
  await setSetting('serviceRate', 5);
  await setSetting('taxEnabled', true);
  await setSetting('taxRate', 10);
  const menu = await db.menuItems.toArray();
  const [menuA, menuB] = [menu[0]!, menu[1]!];

  at(19, 20);
  const late = await addToOrder({ tableId: 5 }, item(menuA.id, 'A', 10_000));
  await pay(late.id, 'cash');

  at(20, 12);
  const one = await addToOrder({ tableId: 1 }, item(menuA.id, 'A', 10_000, 3));
  await addToOrder({ tableId: 1 }, item(null, 'Kerupuk', 5_000, 2));
  const ref: OrderRef = { tableId: 1 };
  await setDiscount(ref, { type: 'amount', value: 4_000 }, one.items[0]!.lineId);
  await setDiscount(ref, { type: 'percent', value: 10 });
  await updateOrderInfo(ref, { guestCount: 4, customerName: 'Budi' });
  await pay(one.id, 'cash', { mode: 'equal', parts: 2 });
  await pay(one.id, 'qris', { mode: 'equal', parts: 2 });

  at(20, 13);
  const away = await createTakeAway('Sari');
  await addToOrder({ orderId: away.id }, item(menuB.id, 'B', 20_000));
  await pay(away.id, 'qris');

  const wrong = await addToOrder({ tableId: 2 }, item(menuB.id, 'B', 20_000));
  await voidOrder(wrong.id, 'Salah input');
  const merged = await addToOrder({ tableId: 3 }, item(menuB.id, 'B', 20_000));
  await addToOrder({ tableId: 4 }, item(menuA.id, 'A', 10_000));
  await mergeOrder(merged.id, 4);
  const open = (await db.orders.where('status').equals('open').first())!;
  await pay(open.id, 'cash', { mode: 'equal', parts: 3 });
  return { one, away, late };
}

describe('laporan', () => {
  it('ringkasan saling cocok dan sama dengan uang yang diterima', async () => {
    await scenario();
    const { summary: s, methods, partial } = await loadReport(day('today'));
    // Order 1: 40.000 − 4.000 − 3.600 = 32.400. Order 2: 20.000.
    expect(s).toMatchObject({ gross: 60_000, discount: 7_600, net: 52_400, orders: 2, guests: 4 });
    expect(s.net + s.service + s.tax + s.rounding).toBe(s.total);
    expect(methods.cash.amount + methods.qris.amount).toBe(s.total);
    expect([methods.cash.count, methods.qris.count]).toEqual([1, 2]);
    expect(s.averagePerOrder).toBe(Math.round(s.total / 2));
    expect(partial.cash).toBeGreaterThan(0);
    expect(partial.qris).toBe(0);
  });

  it('pajak di dalam harga dikeluarkan dari omzet bersih', async () => {
    await setSetting('taxEnabled', true);
    await setSetting('taxRate', 10);
    await setSetting('taxInclusive', true);
    const { id } = await addToOrder({ tableId: 1 }, item(null, 'X', 11_000));
    await pay(id, 'cash');
    const { summary: s } = await loadReport(day('today'));
    expect(s).toMatchObject({ gross: 11_000, includedTax: 1_000, net: 10_000, total: 11_000 });
    expect(s.net + s.service + s.tax + s.rounding).toBe(s.total);
  });

  it('item, kategori, jam, hari, jenis, dan batal', async () => {
    await scenario();
    const r = await loadReport(day('7d'));
    const menu = await db.menuItems.toArray();
    expect(r.items.map((i) => [i.name, i.count, i.amount])).toEqual([
      [menu[0]!.name, 4, 36_000],
      [menu[1]!.name, 1, 20_000],
      ['Kerupuk', 2, 10_000],
    ]);
    expect(r.unsold).toHaveLength(menu.length - 2);
    expect(r.manual).toEqual([{ name: 'Kerupuk', count: 2, amount: 10_000 }]);
    const subtotal = 66_000;
    expect(r.categories.reduce((sum, c) => sum + c.amount, 0)).toBe(subtotal);
    for (const c of r.categories) {
      expect(c.subcategories.reduce((sum, s) => sum + s.amount, 0)).toBe(c.amount);
    }
    expect(r.days).toHaveLength(7);
    expect(r.days.map((d) => d.amount > 0)).toEqual([...Array(5).fill(false), true, true]);
    expect(r.hours.flatMap((v, h) => (v > 0 ? [h] : []))).toEqual([12, 13, 20]);
    expect(r.hours.reduce((a, b) => a + b)).toBe(r.summary.total);
    expect(r.types.dine_in.count).toBe(2);
    expect(r.types.take_away.count).toBe(1);
    // Order yang digabung bukan pembatalan.
    expect(r.voids).toMatchObject({ count: 1, afterPaid: { count: 0 } });
  });

  it('transaksi yang dibatalkan setelah lunas keluar dari penjualan', async () => {
    const { away } = await scenario();
    await expect(voidOrder(away.id, 'Salah input')).rejects.toThrow('berubah');
    await expect(voidOrder(away.id, ' ', true)).rejects.toThrow('alasan');
    await voidOrder(away.id, 'salah INPUT', true);
    const r = await loadReport(day('today'));
    expect(r.summary.orders).toBe(1);
    expect(r.methods.qris.count).toBe(1);
    expect(r.voids).toMatchObject({ count: 2, afterPaid: { count: 1 } });
    expect(r.voids.reasons).toHaveLength(1);
    const order = (await db.orders.get(away.id))!;
    expect(statusLabel(order)).toBe('Dibatalkan setelah lunas');
    expect(await db.payments.where('orderId').equals(away.id).count()).toBe(1);
  });

  it('CSV dan rekap cetak', async () => {
    await scenario();
    const r = await loadReport(day('today'));
    r.items[0]!.name = '+Telur; dadar';
    const csv = reportCsv(r);
    expect(csv).toContain('Omzet bersih;52400\r\n');
    expect(csv).toContain(`"'+Telur; dadar"`);
    expect(reportFilename(r.range)).toBe('laporan-2026-12-20.csv');
    expect(reportFilename(day('7d'))).toBe('laporan-2026-12-14_2026-12-20.csv');

    const text = String.fromCharCode(...recapDoc(r, await getSettings()).build());
    for (const part of ['REKAP HARIAN', '20/12/2026', 'Cash (1)', 'QRIS (2)', 'ITEM MANUAL']) {
      expect(text).toContain(part);
    }
    expect(text).toContain('Order belum lunas');
  });
});

describe('daftar transaksi', () => {
  it('order berjalan ikut hari ini, tidak ikut kemarin', async () => {
    await scenario();
    const today = await loadTransactions(day('today'));
    expect(countByStatus(today)).toEqual({ all: 5, open: 1, paid: 2, void: 2 });
    expect(countByStatus(await loadTransactions(day('yesterday')))).toMatchObject({
      all: 1,
      paid: 1,
    });
  });

  it('cari nomor, meja, nama, dan metode bayar', async () => {
    const { one } = await scenario();
    const rows = await loadTransactions(day('7d'));
    const find = (query: string, method: 'cash' | 'qris' | null = null) =>
      filterTransactions(rows, { query, method }).map((t) => t.order.id);
    expect(find('budi')).toEqual([one.id]);
    expect(find(one.orderNo.toLowerCase())).toEqual([one.id]);
    expect(find('sari')).toHaveLength(1);
    expect(find('', 'qris')).toHaveLength(2);
    expect(find('budi', 'cash')).toEqual([one.id]);
  });
});

describe('skala grafik', () => {
  it.each([
    [0, 1_000],
    [87_000, 100_000],
    [130_000, 200_000],
    [1_000_000, 1_000_000],
  ])('batas %i → %i', (value, max) => expect(niceMax(value)).toBe(max));

  it('angka ringkas', () => {
    expect([0, 500, 250_000, 1_500_000].map(compactRupiah)).toEqual([
      '0',
      '500',
      '250 rb',
      '1,5 jt',
    ]);
  });
});
