import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, type Order } from '@/db';
import {
  deleteArea,
  deleteTable,
  loadAreasWithTables,
  moveTable,
  saveTable,
} from '@/features/tables/tablesRepo';
import { availabilityOf } from './menu/availability';
import { codePrefix } from './menu/menuCode';
import {
  deleteCategory,
  deleteSubcategory,
  moveCategory,
  saveCategory,
  saveMenuItem,
} from './menu/menuRepo';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const order = (tableId: number, status: Order['status']) =>
  db.orders.add({ orderNo: `T-${status}`, tableId, status } as Order);

describe('meja', () => {
  it('meja terisi tidak bisa dihapus atau dinonaktifkan; setelah lunas bisa', async () => {
    const id = await order(1, 'open');
    await expect(deleteTable(1)).rejects.toThrow('terisi');
    await expect(saveTable({ id: 1, name: 'Meja 1', areaId: 1, active: false })).rejects.toThrow(
      'terisi',
    );
    await db.orders.update(id, { status: 'paid' });
    await deleteTable(1);
    expect(await db.diningTables.get(1)).toBeUndefined();
  });

  it('area yang masih punya meja tidak bisa dihapus', async () => {
    await expect(deleteArea(2)).rejects.toThrow('3 meja');
  });

  it('ketukan cepat saat mengurutkan tetap berurutan', async () => {
    await Promise.all([moveTable(1, 1, 1), moveTable(1, 1, 1), moveTable(5, 1, 1)]);
    const [indoor] = await loadAreasWithTables();
    expect(indoor?.tables.map((t) => t.id)).toEqual([2, 3, 1, 4, 5]);
  });
});

describe('kategori', () => {
  it('kategori berisi menu tidak bisa dihapus, tetapi isinya bisa dipindahkan', async () => {
    await db.subcategories.add({ categoryId: 2, name: 'mie', sortOrder: 9 });
    await expect(deleteCategory(1)).rejects.toThrow('masih punya menu');
    await deleteCategory(1, 2);
    expect(await db.menuItems.where('categoryId').equals(2).count()).toBe(10);
    const subs = await db.subcategories.where('categoryId').equals(2).toArray();
    expect(subs.map((s) => s.name).sort()).toEqual(['Kopi', 'Nasi', 'Teh', 'mie']);
    const ids = new Set(subs.map((s) => s.id));
    const items = await db.menuItems.where('categoryId').equals(2).toArray();
    expect(items.every((m) => ids.has(m.subcategoryId ?? -1))).toBe(true);
  });

  it('sub kategori dihapus dengan memindahkan menunya', async () => {
    await expect(deleteSubcategory(1)).rejects.toThrow('masih punya menu');
    await deleteSubcategory(1, null);
    expect((await db.menuItems.get(1))?.subcategoryId).toBeNull();
  });

  it('menolak nama kembar dan bisa diurutkan', async () => {
    const input = { name: ' makanan ', color: '#000000', printTarget: 'bar' as const };
    await expect(saveCategory(input)).rejects.toThrow('sudah ada');
    await moveCategory(3, -1);
    const names = (await db.categories.orderBy('sortOrder').toArray()).map((c) => c.name);
    expect(names).toEqual(['Makanan', 'Camilan', 'Minuman']);
  });
});

describe('menu', () => {
  const base = {
    categoryId: 1,
    subcategoryId: 1,
    price: 1000,
    active: true,
    isFavorite: false,
    soldOutDate: null,
  };

  it('habis hanya berlaku pada tanggalnya, nonaktif berlaku terus', () => {
    const soldOut = { active: true, soldOutDate: '20261220' };
    expect(availabilityOf(soldOut, '20261220')).toBe('soldout');
    expect(availabilityOf(soldOut, '20261221')).toBe('available');
    expect(availabilityOf({ active: false, soldOutDate: null }, '20261221')).toBe('inactive');
  });

  it('membuat kode otomatis dan menolak kode atau nama kembar', async () => {
    await saveMenuItem({ ...base, code: '', name: 'Nasi Uduk' });
    expect(await db.menuItems.where('code').equals('MKN006').count()).toBe(1);
    await expect(saveMenuItem({ ...base, code: 'mkn001', name: 'Lain' })).rejects.toThrow('Kode');
    await expect(saveMenuItem({ ...base, code: '', name: 'nasi uduk' })).rejects.toThrow('sudah');
  });

  it.each([
    ['Makanan', 'MKN'],
    ['Minuman', 'MNM'],
    ['Nasi', 'NSA'],
    ['99', 'XXX'],
  ])('awalan kode %s = %s', (name, prefix) => {
    expect(codePrefix(name)).toBe(prefix);
  });
});
