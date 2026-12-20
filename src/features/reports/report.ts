import { db, type Order, type OrderType, type Payment, type PaymentMethod } from '@/db';
import { loadCatalog, sortMenu, type Catalog } from '@/features/settings/menu/menuRepo';
import { isMerged, loadClosedOrders, loadPaymentsOf } from '@/features/transactions/transactions';
import { lineTotal } from '@/lib/calc';
import { daysOf, inRange, type DateRange } from '@/lib/dateRange';
import { nameKey } from '@/lib/text';

/** Jumlah (porsi atau transaksi) dan nominalnya. */
export interface Tally {
  count: number;
  amount: number;
}
export interface NamedTally extends Tally {
  name: string;
}
export interface ItemSales extends NamedTally {
  category: string;
  subcategory: string;
}
export interface CategorySales extends NamedTally {
  subcategories: NamedTally[];
}

/**
 * gross − discount − includedTax = net
 * net + service + tax + rounding = total = uang yang diterima
 */
export interface Summary {
  gross: number;
  /** Diskon per item dan diskon total. */
  discount: number;
  /** Bagian dari tax yang sudah ada di dalam harga menu. */
  includedTax: number;
  net: number;
  service: number;
  tax: number;
  rounding: number;
  total: number;
  orders: number;
  guests: number;
  averagePerOrder: number;
  /** Hanya dari transaksi yang jumlah tamunya diisi. */
  averagePerGuest: number;
}

export interface Report {
  range: DateRange;
  summary: Summary;
  methods: Record<PaymentMethod, Tally>;
  /** Uang masuk dari order yang belum lunas: ada di laci, belum masuk penjualan. */
  partial: Record<PaymentMethod, number>;
  /** Urut dari omzet terbesar. */
  items: ItemSales[];
  unsold: string[];
  categories: CategorySales[];
  /** Nominal per jam, indeks 0–23. */
  hours: number[];
  days: { start: number; amount: number }[];
  types: Record<OrderType, Tally>;
  voids: Tally & { afterPaid: Tally; reasons: NamedTally[] };
  manual: NamedTally[];
}

export interface ReportInput {
  range: DateRange;
  paid: Order[];
  voided: Order[];
  payments: Payment[];
  partialPayments: Payment[];
  catalog: Catalog;
  now: number;
}

const MANUAL = 'Item manual';
const DELETED = 'Menu yang sudah dihapus';
const NO_SUBCATEGORY = 'Tanpa sub kategori';

const tally = (): Tally => ({ count: 0, amount: 0 });

function add(target: Tally, amount: number, count = 1) {
  target.amount += amount;
  target.count += count;
}

/** Ambil dari map; buat dulu bila belum ada. */
function entry<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key);
  if (value === undefined) {
    value = create();
    map.set(key, value);
  }
  return value;
}

const byAmount = (a: NamedTally, b: NamedTally) =>
  b.amount - a.amount || b.count - a.count || a.name.localeCompare(b.name);
export const byCount = (a: NamedTally, b: NamedTally) => b.count - a.count || byAmount(a, b);

const average = (amount: number, count: number) => (count > 0 ? Math.round(amount / count) : 0);

export function buildReport(input: ReportInput): Report {
  const { range, paid, payments, partialPayments, catalog, now } = input;
  return {
    range,
    summary: summarize(paid),
    methods: tallyMethods(payments),
    partial: {
      cash: sumOf(partialPayments, 'cash'),
      qris: sumOf(partialPayments, 'qris'),
    },
    ...tallyItems(paid, catalog),
    ...tallyTime(paid, range, now),
    types: tallyTypes(paid),
    voids: tallyVoids(input.voided.filter((o) => !isMerged(o))),
  };
}

function summarize(paid: Order[]): Summary {
  const s = {
    gross: 0,
    discount: 0,
    includedTax: 0,
    service: 0,
    tax: 0,
    rounding: 0,
    total: 0,
    guests: 0,
  };
  let guestAmount = 0;
  for (const o of paid) {
    const gross = o.items.reduce((sum, l) => sum + l.price * l.qty, 0);
    s.gross += gross;
    s.discount += gross - o.subtotal + o.discountTotal;
    s.service += o.serviceTotal;
    s.tax += o.taxTotal;
    if (o.taxInclusive) s.includedTax += o.taxTotal;
    s.rounding += o.roundingTotal;
    s.total += o.grandTotal;
    if (o.guestCount) {
      s.guests += o.guestCount;
      guestAmount += o.grandTotal;
    }
  }
  return {
    ...s,
    net: s.gross - s.discount - s.includedTax,
    orders: paid.length,
    averagePerOrder: average(s.total, paid.length),
    averagePerGuest: average(guestAmount, s.guests),
  };
}

const sumOf = (payments: Payment[], method: PaymentMethod) =>
  payments.reduce((sum, p) => (p.method === method ? sum + p.amount : sum), 0);

/** Split bill dengan dua metode terhitung satu transaksi di masing-masing metode. */
function tallyMethods(payments: Payment[]): Report['methods'] {
  const orders = (method: PaymentMethod) =>
    new Set(payments.filter((p) => p.method === method).map((p) => p.orderId)).size;
  return {
    cash: { count: orders('cash'), amount: sumOf(payments, 'cash') },
    qris: { count: orders('qris'), amount: sumOf(payments, 'qris') },
  };
}

/**
 * Nominal item = setelah diskon item, sebelum diskon total, service, dan pajak, sehingga jumlah
 * semua item sama dengan jumlah subtotal.
 */
function tallyItems(paid: Order[], catalog: Catalog) {
  const menu = new Map(catalog.menuItems.map((m) => [m.id, m]));
  const categoryName = new Map(catalog.categories.map((c) => [c.id, c.name]));
  const subName = new Map(catalog.subcategories.map((s) => [s.id, s.name]));

  const items = new Map<number | string, ItemSales>();
  const manual = new Map<string, NamedTally>();
  for (const line of paid.flatMap((o) => o.items)) {
    const amount = lineTotal(line);
    if (line.menuItemId === null) {
      const item = entry(manual, nameKey(line.name), () => ({ name: line.name, ...tally() }));
      add(item, amount, line.qty);
      continue;
    }
    const current = menu.get(line.menuItemId);
    const item = entry(items, line.menuItemId, () => ({
      // Nama sekarang, supaya menu yang namanya diperbaiki tidak tampil dengan nama lama.
      name: current?.name ?? line.name,
      category: current ? (categoryName.get(current.categoryId) ?? DELETED) : DELETED,
      subcategory: subName.get(current?.subcategoryId ?? -1) ?? '',
      ...tally(),
    }));
    add(item, amount, line.qty);
  }

  const manualItems = [...manual.values()].sort(byAmount);
  const sold = [
    ...items.values(),
    ...manualItems.map((m) => ({ ...m, category: MANUAL, subcategory: '' })),
  ].sort(byAmount);

  const categories = new Map<string, Tally & { subs: Map<string, NamedTally> }>();
  for (const item of sold) {
    const category = entry(categories, item.category, () => ({ ...tally(), subs: new Map() }));
    add(category, item.amount, item.count);
    const name = item.subcategory || NO_SUBCATEGORY;
    add(
      entry(category.subs, name, () => ({ name, ...tally() })),
      item.amount,
      item.count,
    );
  }

  return {
    items: sold,
    manual: manualItems,
    unsold: sortMenu(catalog)
      .filter((m) => m.active && !items.has(m.id))
      .map((m) => m.name),
    categories: [...categories]
      .map(([name, { subs, ...total }]) => ({
        name,
        ...total,
        subcategories: [...subs.values()].sort(byAmount),
      }))
      .sort(byAmount),
  };
}

/** Menurut waktu lunas. */
function tallyTime(paid: Order[], range: DateRange, now: number) {
  const hours = new Array<number>(24).fill(0);
  const days = new Map(
    daysOf(range)
      .filter((start) => start <= now)
      .map((start) => [start, 0]),
  );
  for (const { paidAt, grandTotal } of paid) {
    const at = new Date(paidAt ?? 0);
    hours[at.getHours()]! += grandTotal;
    const day = at.setHours(0, 0, 0, 0);
    days.set(day, (days.get(day) ?? 0) + grandTotal);
  }
  return { hours, days: [...days].map(([start, amount]) => ({ start, amount })) };
}

function tallyTypes(paid: Order[]): Report['types'] {
  const types = { dine_in: tally(), take_away: tally() };
  for (const o of paid) add(types[o.type], o.grandTotal);
  return types;
}

function tallyVoids(voided: Order[]): Report['voids'] {
  const all = tally();
  const afterPaid = tally();
  const reasons = new Map<string, NamedTally>();
  for (const o of voided) {
    add(all, o.grandTotal);
    if (o.paidAt !== null) add(afterPaid, o.grandTotal);
    const reason = entry(reasons, nameKey(o.voidReason), () => ({
      name: o.voidReason,
      ...tally(),
    }));
    add(reason, o.grandTotal);
  }
  return { ...all, afterPaid, reasons: [...reasons.values()].sort(byCount) };
}

export async function loadReport(range: DateRange): Promise<Report> {
  const now = Date.now();
  const [{ paid, voided }, open, catalog] = await Promise.all([
    loadClosedOrders(range),
    inRange(now, range) ? db.orders.where('status').equals('open').toArray() : [],
    loadCatalog(),
  ]);
  const [payments, partialPayments] = await Promise.all([
    loadPaymentsOf(paid),
    loadPaymentsOf(open.filter((o) => o.paidAmount > 0)),
  ]);
  return buildReport({ range, paid, voided, payments, partialPayments, catalog, now });
}

/** Persen bulat dari total, untuk tampilan. */
export const share = (amount: number, total: number) =>
  total > 0 ? Math.round((amount / total) * 100) : 0;
