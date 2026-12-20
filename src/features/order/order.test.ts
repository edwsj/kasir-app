import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting } from '@/db';
import { dateStamp } from '@/lib/date';
import { matchMenu, searchMenu } from './menuSearch';
import { joinNote, splitNote } from './note';
import type { NewItem } from './orderLines';
import {
  addToOrder,
  changeLineNote,
  changeLineQty,
  createTakeAway,
  discardEmptyOrders,
  loadBestSellers,
  markBillGiven,
  mergeOrder,
  moveOrder,
  openOrderOfTable,
  repriceOpenOrders,
  updateOrderInfo,
  voidOrder,
} from './orderRepo';

const item = (patch: Partial<NewItem> = {}): NewItem => ({
  menuItemId: 1,
  name: 'Nasi Goreng Spesial',
  price: 25_000,
  qty: 1,
  note: '',
  printTarget: 'kitchen',
  ...patch,
});
const tea = item({ menuItemId: 9, name: 'Teh Manis', price: 8_000, printTarget: 'bar' });
const T1 = { tableId: 1 };
const linesOf = async (tableId: number) =>
  (await openOrderOfTable(tableId))?.items.map((l) => [l.name, l.qty, l.note]);

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('pencarian menu', () => {
  it.each([
    ['ngs', true],
    ['NGS', true],
    ['gor', true],
    ['nas spe', true],
    ['gs', true],
    ['mkn001', true],
    ['mkn', true],
    ['oreng', false],
    ['xyz', false],
  ])('"%s" → Nasi Goreng Spesial: %s', (query, found) => {
    expect(matchMenu(query, 'Nasi Goreng Spesial', 'MKN001') !== null).toBe(found);
  });

  it('mengutamakan awal nama, lalu inisial, lalu kata lain', () => {
    const names = ['Es Teh', 'Mie/Teh Campur', 'Teh Manis', 'Tahu Es Hangat'];
    const items = names.map((name, i) => ({ name, code: `K${i}` }));
    expect(searchMenu(items, 'teh').map((i) => i.name)).toEqual([
      'Teh Manis',
      'Tahu Es Hangat',
      'Es Teh',
      'Mie/Teh Campur',
    ]);
  });
});

describe('catatan', () => {
  it('preset dan teks bebas bolak-balik tanpa berubah', () => {
    const presets = ['Pedas', 'Tanpa Es'];
    const note = joinNote(['Pedas', 'Tanpa Es'], ' telur  setengah matang ');
    expect(note).toBe('Pedas, Tanpa Es, telur setengah matang');
    expect(splitNote(note, presets)).toEqual({
      selected: presets,
      text: 'telur setengah matang',
    });
  });
});

describe('order', () => {
  it('ketukan cepat tidak hilang dan hanya membuat satu order', async () => {
    await Promise.all(Array.from({ length: 10 }, () => addToOrder(T1, item())));
    expect(await db.orders.count()).toBe(1);
    const order = await openOrderOfTable(1);
    expect(order).toMatchObject({
      orderNo: `INV-${dateStamp()}-001`,
      tableNameSnapshot: 'Meja 1',
      grandTotal: 250_000,
    });
    expect(order?.items).toHaveLength(1);
    const logs = await db.orderLogs.toArray();
    expect(logs.filter((l) => l.action === 'create')).toHaveLength(1);
    expect(logs.filter((l) => l.action === 'add_item')).toHaveLength(10);
  });

  it('nomor order berurutan, juga setelah 999', async () => {
    const first = await createTakeAway('A');
    await db.orders.update(first.id, { orderNo: `INV-${dateStamp()}-999` });
    expect((await createTakeAway('B')).orderNo).toBe(`INV-${dateStamp()}-1000`);
    expect((await createTakeAway('C')).orderNo).toBe(`INV-${dateStamp()}-1001`);
  });

  it('catatan berbeda = baris terpisah, catatan sama disatukan', async () => {
    await addToOrder(T1, item({ qty: 3 }));
    const line = async (note: string) =>
      (await openOrderOfTable(1))!.items.find((l) => l.note === note)!.lineId;
    await changeLineNote(T1, await line(''), 'Pedas', 1);
    expect(await linesOf(1)).toEqual([
      ['Nasi Goreng Spesial', 2, ''],
      ['Nasi Goreng Spesial', 1, 'Pedas'],
    ]);
    await addToOrder(T1, item());
    expect((await linesOf(1))?.[0]?.[1]).toBe(3);
    await changeLineNote(T1, await line(''), 'pedas');
    expect(await linesOf(1)).toEqual([['Nasi Goreng Spesial', 4, 'Pedas']]);
  });

  it('harga yang berubah setelah dipesan tidak mengubah item lama', async () => {
    await addToOrder(T1, item());
    await addToOrder(T1, item({ price: 27_000 }));
    expect((await openOrderOfTable(1))?.items.map((l) => l.price)).toEqual([25_000, 27_000]);
  });

  it('item habis dikurangi: order kosong dibuang, yang diberi jumlah tamu tetap', async () => {
    await addToOrder(T1, item());
    const lineId = (await openOrderOfTable(1))!.items[0]!.lineId;
    await changeLineQty(T1, lineId, -1);
    await updateOrderInfo({ tableId: 2 }, { guestCount: 4, customerName: '' });
    await discardEmptyOrders();
    expect(await openOrderOfTable(1)).toBeUndefined();
    expect(await openOrderOfTable(2)).toMatchObject({ guestCount: 4 });
    expect((await db.orderLogs.toArray()).every((l) => l.action === 'create')).toBe(true);
  });

  it('menambah item setelah tagihan diberikan membatalkan status tagihan', async () => {
    await addToOrder(T1, item());
    expect((await markBillGiven(T1)).billPrintedAt).not.toBeNull();
    const info = await updateOrderInfo(T1, { guestCount: 2, customerName: '' });
    expect(info.billPrintedAt).not.toBeNull();
    expect((await addToOrder(T1, tea)).billPrintedAt).toBeNull();
  });

  it('perubahan pajak berlaku untuk order terbuka yang belum ditagih', async () => {
    await addToOrder(T1, item());
    await addToOrder({ tableId: 2 }, item());
    await markBillGiven({ tableId: 2 });
    await setSetting('taxEnabled', true);
    await repriceOpenOrders();
    expect((await openOrderOfTable(1))?.grandTotal).toBe(27_500);
    expect((await openOrderOfTable(2))?.grandTotal).toBe(25_000);
  });

  it('batal wajib pakai alasan dan mengosongkan meja', async () => {
    const { id } = await addToOrder(T1, item());
    await expect(voidOrder(id, ' ')).rejects.toThrow('alasan');
    await voidOrder(id, 'Salah input');
    expect(await openOrderOfTable(1)).toBeUndefined();
    expect(await db.orders.get(id)).toMatchObject({ status: 'void', voidReason: 'Salah input' });
    await expect(changeLineQty({ orderId: id }, 'x', 1)).rejects.toThrow('ditutup');
  });

  it('terlaris dihitung dari jumlah porsi, tanpa order batal', async () => {
    await addToOrder(T1, item({ qty: 2 }));
    await addToOrder(T1, { ...tea, qty: 5 });
    const { id } = await addToOrder({ tableId: 2 }, item({ menuItemId: 3, qty: 50 }));
    await voidOrder(id, 'Batal');
    expect(await loadBestSellers()).toEqual([9, 1]);
  });
});

describe('pindah & gabung', () => {
  it('pindah hanya ke meja kosong', async () => {
    const { id } = await addToOrder(T1, item());
    await addToOrder({ tableId: 2 }, tea);
    await expect(moveOrder(id, 2)).rejects.toThrow('terisi');
    await moveOrder(id, 5);
    expect(await openOrderOfTable(1)).toBeUndefined();
    expect(await openOrderOfTable(5)).toMatchObject({ id, tableNameSnapshot: 'Meja 5' });
    const log = await db.orderLogs.where('orderId').equals(id).last();
    expect(log).toMatchObject({ action: 'move_table', detail: 'Meja 1 → Meja 5' });
  });

  it('gabung menyatukan item dan mengosongkan meja asal', async () => {
    const source = await addToOrder(T1, item({ qty: 2 }));
    await addToOrder(T1, tea);
    const target = await addToOrder({ tableId: 2 }, item());
    await addToOrder({ tableId: 2 }, item({ note: 'Pedas' }));
    await mergeOrder(source.id, 2);

    expect(await openOrderOfTable(1)).toBeUndefined();
    expect(await linesOf(2)).toEqual([
      ['Nasi Goreng Spesial', 3, ''],
      ['Nasi Goreng Spesial', 1, 'Pedas'],
      ['Teh Manis', 1, ''],
    ]);
    expect((await openOrderOfTable(2))?.grandTotal).toBe(108_000);
    expect(await db.orders.get(source.id)).toMatchObject({
      status: 'void',
      grandTotal: 0,
      voidReason: `Digabung ke ${target.orderNo}`,
    });
    const logs = await db.orderLogs.filter((l) => l.action === 'merge').toArray();
    expect(logs.map((l) => l.orderId)).toEqual([source.id, target.id]);
  });
});
