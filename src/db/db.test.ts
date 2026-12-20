import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dateStamp } from '@/lib/date';
import { KasirDB } from './db';

describe('database', () => {
  let db: KasirDB;

  beforeEach(() => {
    db = new KasirDB('test');
  });
  afterEach(() => db.delete());

  it('mengisi data awal saat pertama kali dibuat', async () => {
    expect(await db.areas.count()).toBe(2);
    expect(await db.diningTables.count()).toBe(8);
    expect(await db.categories.count()).toBe(3);
    expect(await db.subcategories.count()).toBe(6);
    expect(await db.menuItems.count()).toBe(15);
  });

  it('menu awal punya kode unik, harga integer, dan relasi yang benar', async () => {
    const items = await db.menuItems.toArray();
    const subs = new Map((await db.subcategories.toArray()).map((s) => [s.id, s]));
    expect(new Set(items.map((i) => i.code)).size).toBe(items.length);
    for (const item of items) {
      expect(Number.isInteger(item.price) && item.price > 0).toBe(true);
      expect(subs.get(item.subcategoryId ?? -1)?.categoryId).toBe(item.categoryId);
    }
  });

  it('tidak mengisi ulang data yang sudah dihapus pengguna', async () => {
    await db.menuItems.clear();
    db.close();
    db = new KasirDB('test');
    expect(await db.menuItems.count()).toBe(0);
  });

  it('versi 1 → 2: menu yang ditandai habis menjadi habis hari ini saja', async () => {
    await db.delete();
    const old = new Dexie('test');
    old.version(1).stores({ menuItems: '++id, code, categoryId, subcategoryId, sortOrder' });
    await old.table('menuItems').bulkAdd([
      { name: 'A', active: true },
      { name: 'B', active: false },
    ]);
    old.close();
    db = new KasirDB('test');
    expect(await db.menuItems.toArray()).toMatchObject([
      { name: 'A', active: true, soldOutDate: null },
      { name: 'B', active: true, soldOutDate: dateStamp() },
    ]);
  });

  it('versi 2 → 3: preset catatan bawaan diganti, preset buatan pengguna tetap', async () => {
    const upgrade = async (value: string[]) => {
      await db.delete();
      const old = new Dexie('test');
      old.version(2).stores({ settings: 'key', menuItems: '++id' });
      await old.table('settings').add({ key: 'notePresets', value });
      old.close();
      db = new KasirDB('test');
      return (await db.settings.get('notePresets'))?.value;
    };
    const before = ['Pedas', 'Tidak pedas', 'Tanpa es', 'Sedikit gula', 'Dibungkus'];
    expect(await upgrade(before)).toContain('Less Sugar');
    expect(await upgrade(['Asin'])).toEqual(['Asin']);
  });

  it('versi 3 → 5: kolom dapur dan pembayaran ditambahkan, isi order tetap', async () => {
    await db.delete();
    const old = new Dexie('test');
    old.version(3).stores({ settings: 'key', menuItems: '++id', orders: '++id' });
    const line = { lineId: 'a', name: 'Nasi', qty: 2 };
    await old.table('orders').add({ items: [{ ...line, kitchenPrintedQty: 0 }] });
    old.close();
    db = new KasirDB('test');
    expect(await db.orders.toArray()).toEqual([
      { id: 1, items: [line], kitchenSent: [], kitchenPrintedAt: null, paidAmount: 0, split: null },
    ]);
  });

  it('melanjutkan id otomatis setelah data awal', async () => {
    const id = await db.areas.add({ name: 'VIP', sortOrder: 3 });
    expect(id).toBe(3);
  });
});
