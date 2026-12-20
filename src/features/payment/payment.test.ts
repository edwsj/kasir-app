import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting, type LinePortion } from '@/db';
import type { NewItem } from '@/features/order/orderLines';
import {
  addToOrder,
  changeLineNote,
  mergeOrder,
  openOrderOfTable,
  repriceOpenOrders,
  setDiscount,
  updateOrderInfo,
  voidOrder,
} from '@/features/order/orderRepo';
import { suggestCash } from './cash';
import { cancelPayment, payOrder, shareInfo, type Share } from './paymentRepo';

const item = (name: string, price: number, qty = 1): NewItem => ({
  menuItemId: null,
  name,
  price,
  qty,
  note: '',
  printTarget: 'kitchen',
});
const T1 = { tableId: 1 };
const EQUAL: Share = { mode: 'equal', parts: 3 };

/** Bayar seperti kasir: jumlah yang diharapkan = yang tampil di layar. */
async function pay(orderId: number, share: Share, cash?: number) {
  const order = (await db.orders.get(orderId))!;
  const payments = await db.payments.where('orderId').equals(orderId).toArray();
  const { amount } = shareInfo(order, payments, share);
  return payOrder({
    orderId,
    share,
    method: cash === undefined ? 'qris' : 'cash',
    cashReceived: cash,
    expected: { amount, paidAmount: order.paidAmount },
  });
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('saran pecahan', () => {
  it.each([
    [87_000, [90_000, 100_000, 150_000]],
    [42_000, [45_000, 50_000, 100_000]],
    [12_000, [15_000, 20_000, 50_000, 100_000]],
    [100_000, [150_000]],
    [230_000, [250_000, 300_000]],
  ])('%i → %j', (total, options) => {
    expect(suggestCash(total)).toEqual(options);
  });
});

describe('bayar penuh', () => {
  it('cash: kembalian dicatat, order lunas, meja kosong', async () => {
    const { id } = await addToOrder(T1, item('Nasi', 87_000));
    const { payment, isLast } = await pay(id, { mode: 'full' }, 100_000);
    expect(isLast).toBe(true);
    expect(payment).toMatchObject({ amount: 87_000, cashReceived: 100_000, change: 13_000 });
    expect(await openOrderOfTable(1)).toBeUndefined();
    const paid = await db.orders.get(id);
    expect(paid).toMatchObject({ status: 'paid', paidAmount: 87_000, split: null });
    expect(paid?.paidAt).toBe(payment.paidAt);
    expect((await db.orderLogs.where('orderId').equals(id).last())?.action).toBe('pay');
  });

  it('ditolak bila uang kurang, total berubah, atau sudah lunas', async () => {
    const { id } = await addToOrder(T1, item('Nasi', 50_000));
    await expect(pay(id, { mode: 'full' }, 49_999)).rejects.toThrow('kurang');
    const stale = { orderId: id, share: { mode: 'full' }, method: 'qris' } as const;
    await addToOrder(T1, item('Teh', 5_000));
    const expected = { amount: 50_000, paidAmount: 0 };
    await expect(payOrder({ ...stale, expected })).rejects.toThrow('berubah');
    await pay(id, { mode: 'full' });
    await expect(pay(id, { mode: 'full' })).rejects.toThrow('ditutup');
    expect(await db.payments.count()).toBe(1);
  });

  it('diskon 100% tetap bisa diselesaikan', async () => {
    const { id } = await addToOrder(T1, item('Nasi', 50_000));
    await setDiscount(T1, { type: 'percent', value: 100, reason: 'Tamu pemilik' });
    const { payment } = await pay(id, { mode: 'full' }, 0);
    expect(payment.amount).toBe(0);
    expect((await db.orders.get(id))?.status).toBe('paid');
  });
});

describe('diskon', () => {
  it('per item dan total, dengan alasan di log', async () => {
    const order = await addToOrder(T1, item('Nasi', 20_000, 2));
    const lineId = order.items[0]!.lineId;
    await setDiscount(T1, { type: 'amount', value: 5_000 }, lineId);
    const next = await setDiscount(T1, { type: 'percent', value: 10, reason: 'Promo' });
    expect(next).toMatchObject({ subtotal: 35_000, discountTotal: 3_500, grandTotal: 31_500 });
    const logs = await db.orderLogs.filter((l) => l.action === 'discount').toArray();
    expect(logs.map((l) => l.detail)).toEqual(['Nasi: Rp 5.000', 'Total: 10% (Promo)']);
    expect((await setDiscount(T1, null)).grandTotal).toBe(35_000);
  });

  it('diskon nominal tidak berlipat saat sebagian porsi diberi catatan', async () => {
    const order = await addToOrder(T1, item('Nasi', 20_000, 2));
    const lineId = order.items[0]!.lineId;
    await setDiscount(T1, { type: 'amount', value: 5_000 }, lineId);
    const next = await changeLineNote(T1, lineId, 'Pedas', 1);
    expect(next.items).toHaveLength(2);
    expect(next.grandTotal).toBe(35_000);
  });
});

describe('split bill', () => {
  it('bagi rata dengan metode berbeda; lunas setelah bagian terakhir', async () => {
    const { id } = await addToOrder(T1, item('Nasi', 100_000));
    const first = await pay(id, EQUAL, 50_000);
    expect(first.isLast).toBe(false);
    expect(first.payment).toMatchObject({ amount: 33_400, splitLabel: 'Bagian 1/3' });
    expect(await openOrderOfTable(1)).toMatchObject({ paidAmount: 33_400 });
    await pay(id, EQUAL);
    expect((await pay(id, EQUAL, 40_000)).isLast).toBe(true);
    const payments = await db.payments.toArray();
    expect(payments.map((p) => [p.amount, p.method])).toEqual([
      [33_400, 'cash'],
      [33_300, 'qris'],
      [33_300, 'cash'],
    ]);
    expect(await db.orders.get(id)).toMatchObject({ status: 'paid', paidAmount: 100_000 });
  });

  it('per item: porsi tidak bisa dibayar dua kali, jumlahnya tepat', async () => {
    const order = await addToOrder(T1, item('Nasi', 25_000, 2));
    const { id, items } = await addToOrder(T1, item('Teh', 8_000));
    await setSetting('taxEnabled', true);
    await repriceOpenOrders();
    const nasi = order.items[0]!.lineId;
    const teh = items[1]!.lineId;
    const portions = (...p: LinePortion[]): Share => ({ mode: 'items', portions: p });

    const first = await pay(id, portions({ lineId: nasi, qty: 1 }), 50_000);
    expect(first.payment.amount).toBe(27_500);
    await expect(pay(id, portions({ lineId: nasi, qty: 2 }))).rejects.toThrow('sudah dibayar');
    await expect(pay(id, portions())).rejects.toThrow('Pilih item');
    const last = await pay(id, portions({ lineId: nasi, qty: 1 }, { lineId: teh, qty: 1 }));
    expect(last).toMatchObject({ isLast: true, payment: { amount: 36_300 } });
    expect((await db.orders.get(id))?.paidAmount).toBe(63_800);
  });

  it('ketukan ganda tidak membayar dua bagian', async () => {
    const { id } = await addToOrder(T1, item('Nasi', 90_000));
    const results = await Promise.allSettled([pay(id, EQUAL), pay(id, EQUAL)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.payments.count()).toBe(1);
  });

  it('setelah sebagian dibayar, isi dan total terkunci', async () => {
    const { id } = await addToOrder(T1, item('Nasi', 90_000));
    await addToOrder({ tableId: 2 }, item('Teh', 5_000));
    await pay(id, EQUAL);
    const locked = 'Sebagian sudah dibayar';
    await expect(addToOrder(T1, item('Teh', 5_000))).rejects.toThrow(locked);
    await expect(setDiscount(T1, { type: 'percent', value: 5 })).rejects.toThrow(locked);
    await expect(voidOrder(id, 'Batal')).rejects.toThrow(locked);
    await expect(mergeOrder(id, 2)).rejects.toThrow(locked);
    await expect(pay(id, { mode: 'full' })).rejects.toThrow('Cara membagi');
    await setSetting('taxEnabled', true);
    await repriceOpenOrders();
    expect((await updateOrderInfo(T1, { guestCount: 3, customerName: '' })).grandTotal).toBe(
      90_000,
    );
  });

  it('bagian yang dibatalkan bisa dibayar lagi dengan nomornya sendiri', async () => {
    const { id } = await addToOrder(T1, item('Nasi', 100_000));
    const first = await pay(id, EQUAL);
    await pay(id, EQUAL);
    await cancelPayment(first.payment.id);
    expect((await pay(id, EQUAL)).payment.splitLabel).toBe('Bagian 1/3');
    const last = await pay(id, EQUAL);
    expect(last).toMatchObject({ isLast: true, payment: { splitLabel: 'Bagian 3/3' } });
    expect((await db.orders.get(id))?.paidAmount).toBe(100_000);
    await expect(cancelPayment(last.payment.id)).rejects.toThrow('tidak bisa dibatalkan');
  });

  it('semua pembayaran dibatalkan membuka kunci order', async () => {
    const { id } = await addToOrder(T1, item('Nasi', 90_000));
    const { payment } = await pay(id, EQUAL);
    await cancelPayment(payment.id);
    expect(await db.orders.get(id)).toMatchObject({ paidAmount: 0, split: null });
    expect((await addToOrder(T1, item('Teh', 5_000))).grandTotal).toBe(95_000);
  });
});
