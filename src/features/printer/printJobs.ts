import { db, getSettings, type Order } from '@/db';
import {
  combineKitchen,
  countChanges,
  kitchenChanges,
  kitchenItems,
} from '@/features/order/kitchen';
import { logReceiptPrinted, markBillPrinted, markKitchenPrinted } from '@/features/order/orderRepo';
import { addPrintJob } from './printerService';
import { sampleDoc, type Sample } from './samples';
import { billDoc, kitchenTicket, receiptDoc, testDoc } from './templates';

const placeOf = (o: Pick<Order, 'type' | 'tableNameSnapshot' | 'customerName'>) =>
  o.type === 'dine_in' ? o.tableNameSnapshot : o.customerName || 'Take Away';

async function buildKitchen(orderId: number, all: boolean) {
  const [order, settings] = await Promise.all([db.orders.get(orderId), getSettings()]);
  if (!order) return null;
  // Order batal: dapur harus menghentikan semua yang sudah dikirim.
  const lines = order.status === 'void' ? [] : order.items;
  const current = kitchenItems(lines);
  const { added, cancelled } = kitchenChanges(lines, order.kitchenSent);
  const changes = { added: all ? current : added, cancelled };
  if (countChanges(changes) === 0) return null;
  const kind = order.kitchenPrintedAt === null ? 'first' : all ? 'reprint' : 'addition';
  return {
    doc: kitchenTicket(order, { ...changes, kind }, settings),
    sent: combineKitchen(current),
    detail: [
      ...changes.added.map((i) => `${i.qty}x ${i.name}`),
      ...changes.cancelled.map((i) => `BATAL ${i.qty}x ${i.name}`),
    ].join(', '),
  };
}

async function buildBill(orderId: number) {
  const [order, settings] = await Promise.all([db.orders.get(orderId), getSettings()]);
  if (order?.status !== 'open' || order.items.length === 0) return null;
  return { order, doc: billDoc(order, settings) };
}

export const loadKitchenDoc = async (orderId: number, all: boolean) =>
  (await buildKitchen(orderId, all))?.doc ?? null;
export const loadBillDoc = async (orderId: number) => (await buildBill(orderId))?.doc ?? null;

/** Cetak yang belum sampai ke dapur, atau semua item bila `all`. */
export function printKitchen(order: Order, all = false) {
  const orderId = order.id;
  addPrintJob({
    key: `kitchen:${orderId}:${all}`,
    label: `Tiket dapur ${placeOf(order)}`,
    build: async () => {
      const built = await buildKitchen(orderId, all);
      return (
        built && {
          bytes: built.doc.build(),
          commit: () => markKitchenPrinted(orderId, built.sent, built.detail),
        }
      );
    },
  });
}

export function printBill(order: Order) {
  const orderId = order.id;
  addPrintJob({
    key: `bill:${orderId}`,
    label: `Tagihan ${placeOf(order)}`,
    build: async () => {
      const built = await buildBill(orderId);
      return built && { bytes: built.doc.build(), commit: () => markBillPrinted(built.order) };
    },
  });
}

async function buildReceipt(orderId: number) {
  const [order, payments, settings] = await Promise.all([
    db.orders.get(orderId),
    db.payments.where('orderId').equals(orderId).toArray(),
    getSettings(),
  ]);
  if (order?.status !== 'paid') return null;
  return { doc: receiptDoc(order, payments, settings), copies: settings.receiptCopies };
}

export const loadReceiptDoc = async (orderId: number) => (await buildReceipt(orderId))?.doc ?? null;

/** Struk lunas, sebanyak jumlah salinan di pengaturan. Dipanggil setelah pembayaran. */
export function printReceipt({ id: orderId, ...order }: Order) {
  addPrintJob({
    key: `receipt:${orderId}`,
    label: `Struk ${placeOf(order)}`,
    build: async () => {
      const built = await buildReceipt(orderId);
      return (
        built && {
          bytes: repeat(built.doc.build(), built.copies),
          commit: () => logReceiptPrinted(orderId),
        }
      );
    },
  });
}

function repeat(bytes: Uint8Array, times: number) {
  const out = new Uint8Array(bytes.length * times);
  for (let i = 0; i < times; i++) out.set(bytes, i * bytes.length);
  return out;
}

export const printTest = () =>
  addPrintJob({
    key: 'test',
    label: 'Tes cetak',
    build: async () => ({ bytes: testDoc(await getSettings()).build() }),
  });

export const printSample = (sample: Sample) =>
  addPrintJob({
    key: `sample:${sample}`,
    label: 'Contoh',
    build: async () => ({ bytes: sampleDoc(sample, await getSettings()).build() }),
  });
