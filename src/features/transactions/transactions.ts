import { db, type Order, type OrderStatus, type Payment, type PaymentMethod } from '@/db';
import { inRange, type DateRange } from '@/lib/dateRange';
import { nameKey } from '@/lib/text';

export interface Transaction {
  order: Order;
  methods: PaymentMethod[];
}

export type StatusFilter = OrderStatus | 'all';

/** Waktu order ditutup, atau dibuka bila masih berjalan. */
export const orderTime = (o: Order) => (o.status === 'void' ? o.voidedAt : o.paidAt) ?? o.createdAt;

export const orderPlace = (o: Order) =>
  o.type === 'dine_in'
    ? o.tableNameSnapshot
    : ['Take Away', o.customerName].filter(Boolean).join(' · ');

/** Order yang digabung ke meja lain: ditutup tanpa item, bukan pembatalan sungguhan. */
export const isMerged = (o: Order) => o.status === 'void' && o.items.length === 0;

export function statusLabel(o: Order): string {
  if (o.status === 'open') return o.paidAmount > 0 ? 'Dibayar sebagian' : 'Berjalan';
  if (o.status === 'paid') return 'Selesai';
  if (isMerged(o)) return 'Digabung';
  return o.paidAt === null ? 'Batal' : 'Dibatalkan setelah lunas';
}

export const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Cash', qris: 'QRIS' };

/** Order lunas dan batal di dalam rentang, menurut waktu ditutupnya. */
export async function loadClosedOrders({ start, end }: DateRange) {
  const [paid, voided] = await Promise.all([
    db.orders.where('paidAt').between(start, end).toArray(),
    db.orders.where('voidedAt').between(start, end).toArray(),
  ]);
  return { paid: paid.filter((o) => o.status === 'paid'), voided };
}

/** Pembayaran untuk order-order ini. Banyak id lebih cepat dibaca sebagai satu rentang. */
export async function loadPaymentsOf(orders: Order[]): Promise<Payment[]> {
  if (orders.length === 0) return [];
  const ids = orders.map((o) => o.id);
  if (ids.length <= 200) return db.payments.where('orderId').anyOf(ids).toArray();
  const wanted = new Set(ids);
  const min = ids.reduce((a, b) => Math.min(a, b));
  const max = ids.reduce((a, b) => Math.max(a, b));
  const rows = await db.payments.where('orderId').between(min, max, true, true).toArray();
  return rows.filter((p) => wanted.has(p.orderId));
}

/** Terbaru di atas. Order berjalan selalu ikut selama rentangnya mencakup sekarang. */
export async function loadTransactions(range: DateRange): Promise<Transaction[]> {
  const [{ paid, voided }, open] = await Promise.all([
    loadClosedOrders(range),
    inRange(Date.now(), range) ? db.orders.where('status').equals('open').toArray() : [],
  ]);
  const orders = [...open, ...paid, ...voided];
  const methods = new Map<number, Set<PaymentMethod>>();
  for (const { orderId, method } of await loadPaymentsOf(orders)) {
    const set = methods.get(orderId);
    if (set) set.add(method);
    else methods.set(orderId, new Set([method]));
  }
  return orders
    .sort((a, b) => orderTime(b) - orderTime(a))
    .map((order) => ({ order, methods: [...(methods.get(order.id) ?? [])] }));
}

export interface TransactionFilter {
  query: string;
  method: PaymentMethod | null;
}

/** Cari di nomor order, meja, dan nama pelanggan. */
export function filterTransactions(rows: Transaction[], { query, method }: TransactionFilter) {
  const key = nameKey(query);
  return rows.filter(
    ({ order, methods }) =>
      (!method || methods.includes(method)) &&
      (!key ||
        nameKey(`${order.orderNo} ${orderPlace(order)} ${order.customerName}`).includes(key)),
  );
}

export function countByStatus(rows: Transaction[]): Record<StatusFilter, number> {
  const counts = { all: rows.length, open: 0, paid: 0, void: 0 };
  for (const { order } of rows) counts[order.status]++;
  return counts;
}
