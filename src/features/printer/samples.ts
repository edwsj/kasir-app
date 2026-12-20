import type { Order, OrderLine, Payment } from '@/db';
import { kitchenItems } from '@/features/order/kitchen';
import type { EscPosBuilder } from './escpos';
import { billDoc, kitchenTicket, receiptDoc, type PrintSettings } from './templates';

/** Contoh cetakan untuk halaman Printer; datanya karangan. */
export const SAMPLES = [
  { value: 'kitchen', label: 'Tiket dapur' },
  { value: 'addition', label: 'Tambahan' },
  { value: 'bill', label: 'Tagihan' },
  { value: 'receipt', label: 'Struk lunas' },
] as const;
export type Sample = (typeof SAMPLES)[number]['value'];

const line = (patch: Pick<OrderLine, 'lineId' | 'name' | 'price'> & Partial<OrderLine>) => ({
  menuItemId: null,
  qty: 2,
  note: '',
  isManual: false,
  lineDiscount: null,
  printTarget: 'kitchen' as const,
  ...patch,
});

function sampleOrder(now: number): Order {
  return {
    id: 0,
    orderNo: 'INV-20260101-001',
    type: 'dine_in',
    tableId: 0,
    tableNameSnapshot: 'Meja 4',
    customerName: '',
    guestCount: 2,
    status: 'paid',
    items: [
      line({ lineId: '1', name: 'Nasi Goreng Spesial', price: 25_000, note: 'Pedas' }),
      line({ lineId: '2', name: 'Teh Manis', price: 8_000, printTarget: 'bar' }),
    ],
    discount: null,
    serviceRate: 0,
    taxRate: 10,
    taxInclusive: false,
    rounding: { step: 0, mode: 'nearest' },
    subtotal: 66_000,
    discountTotal: 0,
    serviceTotal: 0,
    taxTotal: 6_600,
    roundingTotal: 0,
    grandTotal: 72_600,
    billPrintedAt: null,
    kitchenSent: [],
    kitchenPrintedAt: null,
    paidAmount: 72_600,
    split: null,
    createdAt: now,
    updatedAt: now,
    paidAt: now,
    voidedAt: null,
    voidReason: '',
  };
}

export function sampleDoc(sample: Sample, settings: PrintSettings): EscPosBuilder {
  const now = Date.now();
  const order = sampleOrder(now);
  const items = kitchenItems(order.items);
  const one = (index: number) => items.slice(index, index + 1).map((i) => ({ ...i, qty: 1 }));
  const payment: Payment = {
    id: 0,
    orderId: 0,
    method: 'cash',
    amount: 72_600,
    cashReceived: 100_000,
    change: 27_400,
    splitLabel: '',
    portions: null,
    paidAt: now,
  };
  switch (sample) {
    case 'kitchen':
      return kitchenTicket(order, { added: items, cancelled: [], kind: 'first' }, settings);
    case 'addition':
      return kitchenTicket(order, { added: one(0), cancelled: one(1), kind: 'addition' }, settings);
    case 'bill':
      return billDoc(order, settings);
    case 'receipt':
      return receiptDoc(order, [payment], settings);
  }
}
