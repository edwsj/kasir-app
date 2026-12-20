import {
  db,
  type LinePortion,
  type Order,
  type OrderSplit,
  type Payment,
  type PaymentMethod,
} from '@/db';
import { itemsShare, nextEqualShare, unpaidPortions } from '@/lib/calc';
import { UserError } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';

/** Yang akan dibayar sekarang. */
export type Share =
  { mode: 'full' } | { mode: 'equal'; parts: number } | { mode: 'items'; portions: LinePortion[] };

export interface ShareInfo {
  amount: number;
  /** Order lunas setelah bagian ini dibayar. */
  isLast: boolean;
  label: string;
}

export const paidPortions = (payments: Payment[]) => payments.flatMap((p) => p.portions ?? []);

/** Besar bagian yang dibayar sekarang. Dipakai layar dan penyimpanan, jadi selalu sama. */
export function shareInfo(order: Order, payments: Payment[], share: Share): ShareInfo {
  const remaining = order.grandTotal - order.paidAmount;
  const of = share.mode === 'equal' ? `/${share.parts}` : '';
  // Nomor terkecil yang belum dipakai: bagian yang dibatalkan mendapat nomornya kembali.
  const used = new Set(payments.map((p) => p.splitLabel));
  let number = 1;
  while (used.has(`Bagian ${number}${of}`)) number++;
  const label = `Bagian ${number}${of}`;
  switch (share.mode) {
    case 'full':
      return { amount: remaining, isLast: true, label: '' };
    case 'equal': {
      const people = share.parts - payments.length;
      return {
        amount: nextEqualShare(remaining, people, order.rounding.step),
        isLast: people <= 1,
        label,
      };
    }
    case 'items': {
      const paid = paidPortions(payments);
      const left = unpaidPortions(order.items, [...paid, ...share.portions]);
      return {
        amount: itemsShare(order, paid, share.portions, order.paidAmount),
        isLast: left.length === 0,
        label,
      };
    }
  }
}

export interface PayInput {
  orderId: number;
  share: Share;
  method: PaymentMethod;
  /** Uang yang diterima; hanya untuk tunai. */
  cashReceived?: number;
  /** Yang tampil di layar kasir. Bila data sudah berbeda, pembayaran ditolak. */
  expected: { amount: number; paidAmount: number };
}

const METHOD_NAME: Record<PaymentMethod, string> = { cash: 'Tunai', qris: 'QRIS' };

export async function payOrder(input: PayInput): Promise<{ payment: Payment; isLast: boolean }> {
  const { orderId, share, method, expected } = input;
  return db.transaction('rw', db.orders, db.payments, db.orderLogs, async () => {
    const order = await db.orders.get(orderId);
    if (order?.status !== 'open') throw new UserError('Order ini sudah ditutup.');
    if (order.items.length === 0) throw new UserError('Pesanan masih kosong.');
    const payments = await db.payments.where('orderId').equals(orderId).toArray();
    const split = splitOf(share);
    if (payments.length > 0 && JSON.stringify(split) !== JSON.stringify(order.split)) {
      throw new UserError('Cara membagi tidak bisa diganti setelah ada yang dibayar.');
    }
    if (share.mode === 'items') assertPortions(order, payments, share.portions);

    const { amount, isLast, label } = shareInfo(order, payments, share);
    // Mencegah ketukan ganda membayar bagian berikutnya, dan total yang berubah di tengah jalan.
    if (amount !== expected.amount || order.paidAmount !== expected.paidAmount) {
      throw new UserError('Totalnya berubah. Periksa lagi sebelum membayar.');
    }
    const cashReceived = method === 'cash' ? (input.cashReceived ?? 0) : null;
    if (cashReceived !== null && cashReceived < amount) throw new UserError('Uangnya kurang.');

    const now = Date.now();
    const draft: Omit<Payment, 'id'> = {
      orderId,
      method,
      amount,
      cashReceived,
      change: cashReceived === null ? 0 : cashReceived - amount,
      splitLabel: label,
      portions: share.mode === 'items' ? share.portions : null,
      paidAt: now,
    };
    const id = await db.payments.add(draft);
    await db.orders.update(orderId, {
      paidAmount: order.paidAmount + amount,
      split,
      updatedAt: now,
      ...(isLast && { status: 'paid', paidAt: now }),
    });
    await db.orderLogs.add({
      orderId,
      action: 'pay',
      detail: [label, METHOD_NAME[method], formatRupiah(amount)].filter(Boolean).join(' '),
      at: now,
    });
    return { payment: { ...draft, id }, isLast };
  });
}

const splitOf = (share: Share): OrderSplit | null =>
  share.mode === 'full'
    ? null
    : share.mode === 'equal'
      ? { mode: 'equal', parts: share.parts }
      : { mode: 'items' };

function assertPortions(order: Order, payments: Payment[], portions: LinePortion[]) {
  if (!portions.some((p) => p.qty > 0)) throw new UserError('Pilih item yang dibayar dulu.');
  const left = new Map(
    unpaidPortions(order.items, paidPortions(payments)).map((p) => [p.lineId, p.qty]),
  );
  if (portions.some((p) => p.qty > (left.get(p.lineId) ?? 0))) {
    throw new UserError('Sebagian item itu sudah dibayar. Pilih lagi.');
  }
}

/** Batalkan satu bagian yang salah dicatat, selama order belum lunas. */
export async function cancelPayment(paymentId: number) {
  await db.transaction('rw', db.orders, db.payments, db.orderLogs, async () => {
    const payment = await db.payments.get(paymentId);
    const order = payment && (await db.orders.get(payment.orderId));
    if (!payment || order?.status !== 'open') {
      throw new UserError('Pembayaran ini tidak bisa dibatalkan lagi.');
    }
    await db.payments.delete(paymentId);
    const left = await db.payments.where('orderId').equals(order.id).count();
    const now = Date.now();
    await db.orders.update(order.id, {
      paidAmount: order.paidAmount - payment.amount,
      split: left > 0 ? order.split : null,
      updatedAt: now,
    });
    await db.orderLogs.add({
      orderId: order.id,
      action: 'cancel_pay',
      detail: `${payment.splitLabel} ${METHOD_NAME[payment.method]} ${formatRupiah(payment.amount)}`,
      at: now,
    });
  });
}
