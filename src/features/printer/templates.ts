import type { Discount, KitchenItem, Order, Payment, SettingsMap } from '@/db';
import type { KitchenChanges } from '@/features/order/kitchen';
import { lineTotal } from '@/lib/calc';
import { formatDateTime } from '@/lib/date';
import { formatNumber, formatRupiah } from '@/lib/format';
import { charsPerLine, EscPosBuilder } from './escpos';

export type PrintSettings = Pick<
  SettingsMap,
  | 'storeName'
  | 'storeAddress'
  | 'storePhone'
  | 'receiptFooter'
  | 'paperWidth'
  | 'splitOrderTickets'
  | 'autoCut'
  | 'feedLines'
>;

export const newDoc = (s: PrintSettings) => new EscPosBuilder(charsPerLine(s.paperWidth));

/** Kertas digulung keluar dari kepala cetak supaya bisa disobek, lalu dipotong bila ada pemotong. */
export function finish(doc: EscPosBuilder, s: PrintSettings) {
  doc.reset().feed(s.feedLines);
  return s.autoCut ? doc.cut() : doc;
}

const orderPlace = (o: Order) =>
  o.type === 'dine_in' ? o.tableNameSnapshot : `Take Away ${o.customerName}`.trim();

// ---------- Tiket dapur ----------

export interface KitchenTicket extends KitchenChanges {
  /** Cetakan ke-1 tanpa label; berikutnya TAMBAHAN; cetak ulang diberi label sendiri. */
  kind: 'first' | 'addition' | 'reprint';
}

const TARGET_LABEL = { kitchen: 'DAPUR', bar: 'BAR', none: '' };
const KIND_LABEL = { first: '', addition: 'TAMBAHAN', reprint: 'CETAK ULANG' };

export function kitchenTicket(
  order: Order,
  ticket: KitchenTicket,
  s: PrintSettings,
  now = Date.now(),
): EscPosBuilder {
  const doc = newDoc(s);
  const targets = s.splitOrderTickets ? (['kitchen', 'bar'] as const) : [null];
  const sections = targets
    .map((target) => {
      const only = (items: KitchenItem[]) =>
        items.filter((i) => target === null || i.printTarget === target);
      return { target, added: only(ticket.added), cancelled: only(ticket.cancelled) };
    })
    .filter((section) => section.added.length + section.cancelled.length > 0);

  sections.forEach(({ target, added, cancelled }, index) => {
    if (index > 0) {
      doc.reset().feed(1).line('=');
      if (s.autoCut) doc.feed(s.feedLines).cut();
      else doc.feed(1);
    }
    doc.align('center').bold().size('tall');
    if (target) doc.text(TARGET_LABEL[target]);
    const label = added.length > 0 ? KIND_LABEL[ticket.kind] : 'PEMBATALAN';
    if (label) doc.text(`** ${label} **`);
    doc.size('big').text(orderPlace(order).toUpperCase());
    doc.reset().columns(order.orderNo, formatDateTime(now).slice(-5));
    if (order.type === 'dine_in' && order.customerName) doc.text(`Nama: ${order.customerName}`);
    doc.line();
    doc.bold().size('tall');
    for (const item of added) kitchenLine(doc, '', item);
    for (const item of cancelled) kitchenLine(doc, 'BATAL: ', item);
    doc.reset().line();
  });
  return finish(doc, s);
}

function kitchenLine(doc: EscPosBuilder, prefix: string, item: KitchenItem) {
  doc.text(`${prefix}${item.qty}x ${item.name.toUpperCase()}`, 3);
  if (item.note) doc.text(`   > ${item.note.toUpperCase()}`, 5);
}

// ---------- Tagihan & struk ----------

export function storeHeader(doc: EscPosBuilder, s: PrintSettings) {
  doc.align('center').bold().size('big').text(s.storeName).reset().align('center');
  if (s.storeAddress) doc.text(s.storeAddress);
  if (s.storePhone) doc.text(`Telp ${s.storePhone}`);
  doc.reset().line();
}

function orderInfo(doc: EscPosBuilder, order: Order, at: number) {
  doc.columns('No', order.orderNo);
  if (order.type === 'dine_in') doc.columns('Meja', order.tableNameSnapshot);
  else doc.columns('Pesanan', 'Take Away');
  if (order.customerName) doc.columns('Nama', order.customerName);
  if (order.guestCount) doc.columns('Tamu', String(order.guestCount));
  doc.columns('Waktu', formatDateTime(at)).line();
}

export const formatRate = (rate: number) => `${String(rate).replace('.', ',')}%`;

export const discountLabel = (d: Discount | null) =>
  d?.type === 'percent' ? `Diskon ${formatRate(d.value)}` : 'Diskon';

function itemsAndTotals(doc: EscPosBuilder, order: Order) {
  for (const line of order.items) {
    const gross = line.price * line.qty;
    const discount = gross - lineTotal(line);
    doc.text(line.name);
    doc.columns(`  ${line.qty} x ${formatNumber(line.price)}`, formatNumber(gross));
    if (discount > 0) {
      doc.columns(`  ${discountLabel(line.lineDiscount)}`, formatNumber(-discount));
    }
  }
  doc.line();

  const taxLabel = order.taxInclusive ? 'Termasuk pajak' : 'Pajak';
  const rows: [label: string, amount: number][] = [
    [discountLabel(order.discount), -order.discountTotal],
    [`Service ${formatRate(order.serviceRate)}`, order.serviceTotal],
    [`${taxLabel} ${formatRate(order.taxRate)}`, order.taxTotal],
    ['Pembulatan', order.roundingTotal],
  ];
  doc.columns('Subtotal', formatNumber(order.subtotal));
  for (const [label, amount] of rows) {
    if (amount !== 0) doc.columns(label, formatNumber(amount));
  }
  doc.bold().size('tall').columns('TOTAL', formatRupiah(order.grandTotal)).reset();
}

const stamp = (doc: EscPosBuilder, text: string) =>
  doc.feed(1).align('center').bold().size('tall').text(text).reset();

export function billDoc(order: Order, s: PrintSettings, now = Date.now()): EscPosBuilder {
  const doc = newDoc(s);
  storeHeader(doc, s);
  doc.align('center').text('TAGIHAN SEMENTARA').reset();
  orderInfo(doc, order, now);
  itemsAndTotals(doc, order);
  stamp(doc, '** BELUM LUNAS **');
  return finish(doc, s);
}

const METHOD_LABEL = { cash: 'Tunai', qris: 'QRIS' };

export function receiptDoc(order: Order, payments: Payment[], s: PrintSettings): EscPosBuilder {
  const doc = newDoc(s);
  storeHeader(doc, s);
  orderInfo(doc, order, order.paidAt ?? Date.now());
  itemsAndTotals(doc, order);
  doc.line();
  for (const p of payments) {
    const label = p.splitLabel ? `${p.splitLabel} (${METHOD_LABEL[p.method]})` : '';
    doc.columns(label || `Bayar ${METHOD_LABEL[p.method]}`, formatNumber(p.amount));
    if (p.method === 'cash' && p.cashReceived !== null) {
      doc.columns('Uang diterima', formatNumber(p.cashReceived));
      doc.columns('Kembalian', formatNumber(p.change));
    }
  }
  stamp(doc, '** LUNAS **');
  if (s.receiptFooter) doc.feed(1).align('center').text(s.receiptFooter);
  return finish(doc, s);
}

export function testDoc(s: PrintSettings, now = Date.now()): EscPosBuilder {
  const doc = newDoc(s);
  doc.align('center').bold().size('big').text('TES CETAK').reset();
  doc.align('center').text(s.storeName).text(formatDateTime(now)).reset().line();
  doc.text('1234567890'.repeat(5).slice(0, doc.width));
  doc.columns('Kiri', 'Kanan');
  doc.bold().text('Tebal').bold(false);
  doc.size('tall').text('Tinggi').size('big').text('Besar').reset();
  doc.line().align('center');
  doc.text(`Kertas ${s.paperWidth} mm, ${doc.width} karakter. Angka di atas harus pas satu baris.`);
  return finish(doc, s);
}
