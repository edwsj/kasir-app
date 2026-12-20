import {
  db,
  getPricingSettings,
  type Discount,
  type KitchenItem,
  type Order,
  type OrderAction,
} from '@/db';
import { calcTotals } from '@/lib/calc';
import { dateStamp } from '@/lib/date';
import { UserError } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { cleanText } from '@/lib/text';
import { combineKitchen } from './kitchen';
import {
  addItem,
  changeQty,
  countItems,
  mergeLines,
  setLineDiscount,
  setNote,
  type NewItem,
} from './orderLines';

/** Order dituju lewat mejanya (dibuat otomatis saat item pertama) atau lewat id (take away). */
export type OrderRef = { tableId: number } | { orderId: number };

interface LogDraft {
  action: OrderAction;
  detail: string;
}

const TX_TABLES = [db.orders, db.orderLogs, db.settings, db.diningTables];

export const openOrderOfTable = (tableId: number) =>
  db.orders.where('[status+tableId]').equals(['open', tableId]).first();

export async function findOpenOrder(ref: OrderRef): Promise<Order | undefined> {
  if ('tableId' in ref) return openOrderOfTable(ref.tableId);
  const order = await db.orders.get(ref.orderId);
  return order?.status === 'open' ? order : undefined;
}

const addLog = (orderId: number, { action, detail }: LogDraft) =>
  db.orderLogs.add({ orderId, action, detail, at: Date.now() });

/** INV-YYYYMMDD-001, urut per hari. Dibandingkan sebagai angka supaya lewat 999 tetap benar. */
async function nextOrderNo(): Promise<string> {
  const prefix = `INV-${dateStamp()}-`;
  const used = await db.orders.where('orderNo').startsWith(prefix).keys();
  const last = used.reduce<number>((max, no) => {
    return Math.max(max, Number(String(no).slice(prefix.length)));
  }, 0);
  return `${prefix}${String(last + 1).padStart(3, '0')}`;
}

async function createOrder(
  init: Pick<Order, 'type' | 'tableId' | 'tableNameSnapshot' | 'customerName'>,
): Promise<Order> {
  const now = Date.now();
  const draft: Omit<Order, 'id'> = {
    ...init,
    orderNo: await nextOrderNo(),
    guestCount: null,
    status: 'open',
    items: [],
    discount: null,
    serviceRate: 0,
    taxRate: 0,
    taxInclusive: false,
    rounding: { step: 0, mode: 'nearest' },
    subtotal: 0,
    discountTotal: 0,
    serviceTotal: 0,
    taxTotal: 0,
    roundingTotal: 0,
    grandTotal: 0,
    billPrintedAt: null,
    kitchenSent: [],
    kitchenPrintedAt: null,
    paidAmount: 0,
    split: null,
    createdAt: now,
    updatedAt: now,
    paidAt: null,
    voidedAt: null,
    voidReason: '',
  };
  const id = await db.orders.add(draft);
  await addLog(id, { action: 'create', detail: init.tableNameSnapshot || 'Take Away' });
  return { ...draft, id };
}

/** Hitung ulang total memakai tarif yang berlaku sekarang. */
async function reprice(order: Order): Promise<Order> {
  if (order.paidAmount > 0) return order; // sebagian sudah dibayar dengan total ini
  const priced = { ...order, ...(await getPricingSettings()) };
  return { ...priced, ...calcTotals(priced) };
}

/** Total tidak boleh berubah setelah ada bagian yang dibayar. */
function assertUnpaid(...orders: Order[]) {
  if (orders.some((o) => o.paidAmount > 0)) {
    throw new UserError('Sebagian sudah dibayar. Batalkan pembayarannya dulu di halaman Bayar.');
  }
}

/**
 * Semua perubahan order lewat sini: baca versi terbaru, ubah, hitung ulang, simpan, catat log,
 * dalam satu transaksi. Ketukan cepat beruntun antre, jadi tidak ada yang hilang.
 */
async function mutate(ref: OrderRef, change: (order: Order) => [Partial<Order>, LogDraft?]) {
  return db.transaction('rw', TX_TABLES, async () => {
    let order = await findOpenOrder(ref);
    if (!order) {
      if ('orderId' in ref) throw new UserError('Order ini sudah ditutup.');
      const table = await db.diningTables.get(ref.tableId);
      if (!table) throw new UserError('Meja tidak ditemukan.');
      order = await createOrder({
        type: 'dine_in',
        tableId: table.id,
        tableNameSnapshot: table.name,
        customerName: '',
      });
    }
    const [patch, log] = change(order);
    const repriced = 'discount' in patch || (patch.items && patch.items !== order.items);
    if (repriced) assertUnpaid(order);
    // Isi berubah setelah tagihan diberikan: tagihannya tidak berlaku lagi.
    const billPrintedAt = patch.billPrintedAt ?? (repriced ? null : order.billPrintedAt);
    const next = await reprice({ ...order, ...patch, billPrintedAt, updatedAt: Date.now() });
    await db.orders.put(next);
    if (log) await addLog(next.id, log);
    return next;
  });
}

const describeDiscount = (name: string, discount: Discount | null) => {
  if (!discount) return `${name}: dihapus`;
  const value = discount.type === 'percent' ? `${discount.value}%` : formatRupiah(discount.value);
  return `${name}: ${value}${discount.reason ? ` (${discount.reason})` : ''}`;
};

/** Diskon total, atau diskon satu baris bila `lineId` diisi. null menghapus diskon. */
export const setDiscount = (ref: OrderRef, discount: Discount | null, lineId?: string) =>
  mutate(ref, (order) => {
    const clean = discount && discount.value > 0 ? discount : null;
    const line = order.items.find((l) => l.lineId === lineId);
    if (lineId && !line) throw new UserError('Item ini sudah tidak ada.');
    return [
      line ? { items: setLineDiscount(order.items, line.lineId, clean) } : { discount: clean },
      { action: 'discount', detail: describeDiscount(line?.name ?? 'Total', clean) },
    ];
  });

const describe = (name: string, qty: number, note = '') =>
  `${name} ×${qty}${note ? ` (${note})` : ''}`;

export const addToOrder = (ref: OrderRef, item: NewItem) => {
  if (!cleanText(item.name)) return Promise.reject(new UserError('Nama item wajib diisi.'));
  return mutate(ref, (order) => [
    { items: addItem(order.items, item) },
    { action: 'add_item', detail: describe(item.name, item.qty, item.note) },
  ]);
};

export const changeLineQty = (ref: OrderRef, lineId: string, delta: number) =>
  mutate(ref, (order) => {
    const line = order.items.find((l) => l.lineId === lineId);
    if (!line) return [{}];
    const qty = Math.max(delta, -line.qty);
    return [
      { items: changeQty(order.items, lineId, delta) },
      {
        action: qty > 0 ? 'add_item' : 'remove_item',
        detail: describe(line.name, Math.abs(qty), line.note),
      },
    ];
  });

export const changeLineNote = (ref: OrderRef, lineId: string, note: string, portions?: number) =>
  mutate(ref, (order) => [{ items: setNote(order.items, lineId, note, portions) }]);

export const updateOrderInfo = (ref: OrderRef, info: Pick<Order, 'guestCount' | 'customerName'>) =>
  mutate(ref, () => [{ ...info, customerName: cleanText(info.customerName) }]);

export const markBillGiven = (ref: OrderRef) =>
  mutate(ref, (order) => [
    { billPrintedAt: Date.now() },
    { action: 'print_bill', detail: String(order.grandTotal) },
  ]);

/**
 * Catat tagihan yang baru tercetak. Status menunggu bayar hanya berlaku bila isi order belum
 * berubah sejak tagihan itu disusun.
 */
export const markBillPrinted = ({ id, updatedAt, grandTotal }: Order) =>
  db.transaction('rw', TX_TABLES, async () => {
    const order = await findOpenOrder({ orderId: id });
    if (!order) return;
    if (order.updatedAt === updatedAt) await db.orders.update(id, { billPrintedAt: Date.now() });
    await addLog(id, { action: 'print_bill', detail: String(grandTotal) });
  });

/** Catat apa yang sekarang dipegang dapur. Dipanggil hanya setelah tiketnya benar-benar terkirim. */
export const markKitchenPrinted = (orderId: number, kitchenSent: KitchenItem[], detail: string) =>
  db.transaction('rw', TX_TABLES, async () => {
    await db.orders.update(orderId, { kitchenSent, kitchenPrintedAt: Date.now() });
    await addLog(orderId, { action: 'print_kitchen', detail });
  });

export const createTakeAway = (customerName: string) =>
  db.transaction('rw', TX_TABLES, () =>
    createOrder({
      type: 'take_away',
      tableId: null,
      tableNameSnapshot: '',
      customerName: cleanText(customerName),
    }),
  );

export async function moveOrder(orderId: number, targetTableId: number) {
  return db.transaction('rw', TX_TABLES, async () => {
    const order = await findOpenOrder({ orderId });
    const target = await db.diningTables.get(targetTableId);
    if (!order || !target) throw new UserError('Order atau meja tidak ditemukan.');
    if (await openOrderOfTable(targetTableId)) {
      throw new UserError(`${target.name} baru saja terisi. Pilih meja lain.`);
    }
    await db.orders.update(orderId, {
      tableId: target.id,
      tableNameSnapshot: target.name,
      updatedAt: Date.now(),
    });
    await addLog(orderId, {
      action: 'move_table',
      detail: `${order.tableNameSnapshot} → ${target.name}`,
    });
  });
}

/**
 * Gabungkan order ke order meja lain. Order asal ditutup sebagai void tanpa item supaya nomornya
 * tetap terlacak dan nilainya tidak terhitung dua kali.
 */
export async function mergeOrder(sourceId: number, targetTableId: number) {
  return db.transaction('rw', TX_TABLES, async () => {
    const source = await findOpenOrder({ orderId: sourceId });
    const target = await openOrderOfTable(targetTableId);
    if (!source || !target) throw new UserError('Meja tujuan sudah kosong. Pilih meja lain.');
    if (source.id === target.id) throw new UserError('Pilih meja yang berbeda.');
    assertUnpaid(source, target);

    const now = Date.now();
    const guests = (source.guestCount ?? 0) + (target.guestCount ?? 0);
    await db.orders.put(
      await reprice({
        ...target,
        items: mergeLines(target.items, source.items),
        guestCount: guests || null,
        // Dapur sudah memegang tiket kedua meja; jangan dicetak ulang.
        kitchenSent: combineKitchen([...target.kitchenSent, ...source.kitchenSent]),
        kitchenPrintedAt: target.kitchenPrintedAt ?? source.kitchenPrintedAt,
        billPrintedAt: null,
        updatedAt: now,
      }),
    );
    await db.orders.put(
      await reprice({
        ...source,
        items: [],
        kitchenSent: [],
        status: 'void',
        billPrintedAt: null,
        updatedAt: now,
        voidedAt: now,
        voidReason: `Digabung ke ${target.orderNo}`,
      }),
    );
    const detail = `${source.tableNameSnapshot} (${source.orderNo}) → ${target.tableNameSnapshot} (${target.orderNo}), ${countItems(source.items)} item`;
    await addLog(source.id, { action: 'merge', detail });
    await addLog(target.id, { action: 'merge', detail });
  });
}

/**
 * @param afterPaid membatalkan transaksi yang sudah lunas. Pembayarannya tetap tersimpan sebagai
 * catatan, tetapi order ini tidak lagi dihitung di laporan penjualan.
 */
export async function voidOrder(orderId: number, reason: string, afterPaid = false) {
  const voidReason = cleanText(reason);
  if (!voidReason) throw new UserError('Pilih atau tulis alasannya dulu.');
  await db.transaction('rw', TX_TABLES, async () => {
    const order = await db.orders.get(orderId);
    if (order?.status !== (afterPaid ? 'paid' : 'open')) {
      throw new UserError('Status order ini sudah berubah. Buka lagi untuk melihatnya.');
    }
    if (!afterPaid) assertUnpaid(order);
    const now = Date.now();
    await db.orders.update(orderId, {
      status: 'void',
      voidedAt: now,
      updatedAt: now,
      voidReason,
    });
    const detail = afterPaid ? `Setelah lunas: ${voidReason}` : voidReason;
    await addLog(orderId, { action: 'void', detail });
  });
}

/** Catat struk yang sudah terkirim ke printer. */
export const logReceiptPrinted = (orderId: number) =>
  addLog(orderId, { action: 'print_receipt', detail: '' });

/**
 * Buang order terbuka yang tidak berisi apa pun (semua item dihapus lagi), supaya mejanya kembali
 * kosong. Order yang pembatalannya belum dicetak ke dapur tetap disimpan, dan yang sudah diberi nama pelanggan atau jumlah tamu dianggap sengaja dibuka.
 */
export async function discardEmptyOrders() {
  await db.transaction('rw', TX_TABLES, async () => {
    const open = await db.orders.where('status').equals('open').toArray();
    const empty = open
      .filter(
        (o) =>
          o.items.length === 0 &&
          o.kitchenSent.length === 0 &&
          o.guestCount === null &&
          !o.customerName,
      )
      .map((o) => o.id);
    if (empty.length === 0) return;
    await db.orderLogs.where('orderId').anyOf(empty).delete();
    await db.orders.bulkDelete(empty);
  });
}

/** Pajak, service, atau pembulatan diubah: order terbuka ikut, kecuali yang tagihannya sudah diberikan. */
export async function repriceOpenOrders() {
  await db.transaction('rw', TX_TABLES, async () => {
    const open = await db.orders.where('status').equals('open').toArray();
    for (const order of open) {
      if (order.billPrintedAt === null) await db.orders.put(await reprice(order));
    }
  });
}

const BEST_SELLER_DAYS = 30;
const BEST_SELLER_LIMIT = 20;

/** Id menu terlaris 30 hari terakhir, dari yang paling banyak terjual. */
export async function loadBestSellers(): Promise<number[]> {
  const since = Date.now() - BEST_SELLER_DAYS * 86_400_000;
  const sold = new Map<number, number>();
  await db.orders
    .where('createdAt')
    .aboveOrEqual(since)
    .each((order) => {
      if (order.status === 'void') return;
      for (const { menuItemId, qty } of order.items) {
        if (menuItemId !== null) sold.set(menuItemId, (sold.get(menuItemId) ?? 0) + qty);
      }
    });
  return [...sold]
    .sort((a, b) => b[1] - a[1])
    .slice(0, BEST_SELLER_LIMIT)
    .map(([id]) => id);
}
