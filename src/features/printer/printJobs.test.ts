import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, setSetting, type Order } from '@/db';
import type { NewItem } from '@/features/order/orderLines';
import {
  addToOrder,
  changeLineNote,
  changeLineQty,
  discardEmptyOrders,
  mergeOrder,
  openOrderOfTable,
  voidOrder,
} from '@/features/order/orderRepo';
import type { PrintJob } from './printQueue';
import { printBill, printKitchen, printReceipt } from './printJobs';

const printed = vi.hoisted(() => ({ text: '', jobs: [] as PrintJob[] }));
vi.mock('./printerService', () => ({ addPrintJob: (job: PrintJob) => printed.jobs.push(job) }));

/** Jalankan pekerjaan cetak terakhir seolah printer menerima semuanya; hasilkan teksnya. */
async function finishPrint(fail = false) {
  const built = await printed.jobs.pop()!.build();
  if (!built) return null;
  if (!fail) await built.commit?.();
  return String.fromCharCode(...built.bytes);
}

const T1 = { tableId: 1 };
const nasi: NewItem = {
  menuItemId: 1,
  name: 'Nasi Goreng',
  price: 25_000,
  qty: 2,
  note: '',
  printTarget: 'kitchen',
};
const teh: NewItem = { ...nasi, menuItemId: 2, name: 'Teh Manis', qty: 1, printTarget: 'bar' };
const order = async (tableId = 1) => (await openOrderOfTable(tableId)) as Order;
const lineId = async (name: string) =>
  (await order()).items.find((l) => l.name === name && !l.note)!.lineId;
const kitchen = async (all = false, fail = false) => {
  printKitchen(await order(), all);
  return finishPrint(fail);
};

beforeEach(async () => {
  printed.jobs = [];
  await db.delete();
  await db.open();
});

describe('tiket dapur', () => {
  it('tiket kedua hanya berisi item tambahan', async () => {
    await addToOrder(T1, nasi);
    const first = await kitchen();
    expect(first).toContain('2x NASI GORENG');
    expect(first).not.toContain('TAMBAHAN');

    expect(await kitchen()).toBeNull();

    await addToOrder(T1, { ...nasi, qty: 1 });
    await addToOrder(T1, teh);
    const second = await kitchen();
    expect(second).toContain('TAMBAHAN');
    expect(second).toContain('1x NASI GORENG');
    expect(second).toContain('1x TEH MANIS');
    expect(second).not.toContain('3x');
    const logs = await db.orderLogs.filter((l) => l.action === 'print_kitchen').toArray();
    expect(logs.map((l) => l.detail)).toEqual(['2x Nasi Goreng', '1x Nasi Goreng, 1x Teh Manis']);
  });

  it('gagal cetak tidak menandai item sudah sampai di dapur', async () => {
    await addToOrder(T1, nasi);
    await kitchen(false, true);
    expect(await kitchen()).toContain('2x NASI GORENG');
  });

  it('jumlah dikurangi atau item dihapus setelah dicetak → BATAL', async () => {
    await addToOrder(T1, nasi);
    await addToOrder(T1, teh);
    await kitchen();
    await changeLineQty(T1, await lineId('Nasi Goreng'), -1);
    const reduced = await kitchen();
    expect(reduced).toContain('BATAL: 1x NASI GORENG');
    expect(reduced).not.toContain('TEH');

    await changeLineQty(T1, await lineId('Nasi Goreng'), -1);
    await changeLineQty(T1, await lineId('Teh Manis'), -1);
    await discardEmptyOrders();
    const removed = await kitchen();
    expect(removed).toContain('BATAL: 1x NASI GORENG');
    expect(removed).toContain('BATAL: 1x TEH MANIS');
    await discardEmptyOrders();
    expect(await openOrderOfTable(1)).toBeUndefined();
  });

  it('catatan diubah setelah dicetak → batal yang lama, buat yang baru', async () => {
    await addToOrder(T1, nasi);
    await kitchen();
    await changeLineNote(T1, await lineId('Nasi Goreng'), 'Pedas', 1);
    const ticket = await kitchen();
    expect(ticket).toContain('1x NASI GORENG');
    expect(ticket).toContain('> PEDAS');
    expect(ticket).toContain('BATAL: 1x NASI GORENG');
  });

  it('cetak ulang semua berisi semua item', async () => {
    await addToOrder(T1, nasi);
    await kitchen();
    await addToOrder(T1, teh);
    const ticket = await kitchen(true);
    expect(ticket).toContain('CETAK ULANG');
    expect(ticket).toContain('2x NASI GORENG');
    expect(ticket).toContain('1x TEH MANIS');
    expect(await kitchen()).toBeNull();
  });

  it('item tanpa tujuan cetak tidak masuk tiket', async () => {
    await addToOrder(T1, { ...teh, printTarget: 'none' });
    expect(await kitchen()).toBeNull();
  });

  it('gabung meja tidak mencetak ulang; batal order memberi tahu dapur', async () => {
    await addToOrder(T1, nasi);
    await kitchen();
    await addToOrder({ tableId: 2 }, teh);
    await mergeOrder((await order()).id, 2);
    const target = await order(2);
    printKitchen(target);
    const ticket = await finishPrint();
    expect(ticket).toContain('1x TEH MANIS');
    expect(ticket).not.toContain('NASI');

    await voidOrder(target.id, 'Pelanggan batal');
    printKitchen(target);
    const cancel = await finishPrint();
    expect(cancel).toContain('PEMBATALAN');
    expect(cancel).toContain('BATAL: 2x NASI GORENG');
  });
});

describe('tagihan dan struk', () => {
  it('tagihan menandai meja menunggu bayar, kecuali order berubah selagi mencetak', async () => {
    await addToOrder(T1, nasi);
    printBill(await order());
    expect(await finishPrint()).toContain('BELUM LUNAS');
    expect((await order()).billPrintedAt).not.toBeNull();

    await addToOrder(T1, teh);
    printBill(await order());
    const built = await printed.jobs.pop()!.build();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await addToOrder(T1, teh);
    await built?.commit?.();
    expect((await order()).billPrintedAt).toBeNull();
  });

  it('struk hanya untuk order lunas, sebanyak jumlah salinan', async () => {
    await addToOrder(T1, nasi);
    const open = await order();
    printReceipt(open);
    expect(await finishPrint()).toBeNull();
    await db.orders.update(open.id, { status: 'paid', paidAt: Date.now() });
    await setSetting('receiptCopies', 2);
    printReceipt(open);
    expect((await finishPrint())?.split('** LUNAS **')).toHaveLength(3);
  });
});
