import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, getSettings, SCHEMA_VERSION, setSetting } from '@/db';
import { addToOrder, openOrderOfTable } from '@/features/order/orderRepo';
import { payOrder } from '@/features/payment/paymentRepo';
import {
  applyRestore,
  backupFilename,
  backupOverdue,
  createBackup,
  DAY,
  encodeBackup,
  prepareRestore,
  resetData,
  type Backup,
} from './backup';

const item = {
  menuItemId: 1,
  name: 'Nasi',
  price: 25_000,
  qty: 2,
  note: 'Pedas',
  printTarget: 'kitchen' as const,
};
const printer = { id: 'hp-ini', name: 'RPP02N', channel: null };

/** Satu order lunas, satu masih berjalan. */
async function fill() {
  const { id } = await addToOrder({ tableId: 1 }, item);
  await payOrder({
    orderId: id,
    share: { mode: 'full' },
    method: 'qris',
    expected: { amount: 50_000, paidAmount: 0 },
  });
  await addToOrder({ tableId: 2 }, item);
}

/** Lewat teks, seperti file sungguhan. */
const toFile = async () => JSON.stringify(await createBackup());
const edit = async (change: (b: Backup) => void) => {
  const backup = JSON.parse(await toFile()) as Backup;
  change(backup);
  return JSON.stringify(backup);
};
const dump = () => Promise.all(db.tables.map((t) => t.toArray()));

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('backup dan restore', () => {
  it('SCHEMA_VERSION sama dengan versi database', () => {
    expect(db.verno).toBe(SCHEMA_VERSION);
  });

  it('nama file', () => {
    expect(backupFilename(new Date(2026, 11, 20, 7, 5))).toBe('kasir-backup-20261220-0705.json');
  });

  it('semua tabel kembali persis sama di HP yang kosong', async () => {
    await fill();
    await setSetting('storeName', 'Kopi Senja');
    await setSetting('lastBackupAt', 0);
    const before = await dump();
    const file = await toFile();
    expect(Object.keys((JSON.parse(file) as Backup).data)).toHaveLength(db.tables.length);

    await resetData('all');
    const prepared = await prepareRestore(file);
    expect(prepared.summary).toMatchObject({
      storeName: 'Kopi Senja',
      menus: 15,
      orders: 2,
      openOrders: 1,
      hasQris: false,
    });
    expect(await db.orders.count()).toBe(0);
    await applyRestore({ ...prepared, summary: { ...prepared.summary, exportedAt: 0 } });
    expect(await dump()).toEqual(before);
    // Nomor order dan id melanjutkan, tidak bertabrakan.
    const next = await addToOrder({ tableId: 3 }, item);
    expect(next.orderNo).toMatch(/-003$/);
  });

  it('gambar QRIS kembali byte demi byte', async () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => i % 256);
    // Tanpa lewat database: fake-indexeddb tidak menyimpan Blob dengan utuh.
    const qrisImage = { key: 'qrisImage', value: new Blob([bytes], { type: 'image/webp' }) };
    const { data: tables } = await createBackup();
    const file = JSON.stringify(
      await encodeBackup({ ...tables, settings: [qrisImage] }, new Date()),
    );
    const { data, summary } = await prepareRestore(file);
    const blob = data.settings!.find((r) => r.key === 'qrisImage')!.value as Blob;
    expect(summary.hasQris).toBe(true);
    expect(blob.type).toBe('image/webp');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
  });

  it('printer HP ini dipertahankan', async () => {
    const file = await toFile();
    await setSetting('printerDevice', printer);
    await applyRestore(await prepareRestore(file));
    expect((await getSettings()).printerDevice).toEqual(printer);
  });

  it.each<[string, (b: Backup) => void, string]>([
    ['aplikasi lain', (b) => Object.assign(b, { app: 'lain' }), 'bukan file backup Kasir'],
    ['versi lebih baru', (b) => (b.schemaVersion = SCHEMA_VERSION + 1), 'lebih baru'],
    ['tabel hilang', (b) => delete b.data.payments, 'payments'],
    ['harga bukan angka', (b) => (b.data.menuItems![0]!.price = '25000'), 'menuItems'],
    ['id ganda', (b) => b.data.menuItems!.push(b.data.menuItems![0]!), 'ganda'],
    ['item order rusak', (b) => (b.data.orders![0]!.items = [{}]), 'item order'],
  ])('ditolak: %s', async (_, change, message) => {
    await fill();
    const before = await dump();
    await expect(prepareRestore(await edit(change))).rejects.toThrow(message);
    expect(await dump()).toEqual(before);
  });

  it('ditolak: bukan JSON atau terpotong', async () => {
    await expect(prepareRestore('kode;kategori')).rejects.toThrow('bukan file backup');
    await expect(prepareRestore((await toFile()).slice(0, 500))).rejects.toThrow('terpotong');
  });

  it('gagal di tengah penulisan: data lama tetap utuh', async () => {
    await fill();
    const before = await dump();
    const prepared = await prepareRestore(
      await edit((b) => (b.data.orders![1]!.orderNo = b.data.orders![0]!.orderNo)),
    );
    await expect(applyRestore(prepared)).rejects.toThrow();
    expect(await dump()).toEqual(before);
  });

  it('pengaturan asing atau salah jenis diabaikan', async () => {
    const file = await edit((b) => {
      b.data.settings = [
        { key: 'storeName', value: 5 },
        { key: 'aneh', value: 1 },
        { key: 'taxRate', value: 11 },
      ];
    });
    const { data } = await prepareRestore(file);
    expect(data.settings).toEqual([{ key: 'taxRate', value: 11 }]);
  });

  it('backup versi lama dinaikkan dengan upgrade database yang sama', async () => {
    await fill();
    const file = await edit((b) => {
      b.schemaVersion = 3;
      for (const order of b.data.orders!) {
        for (const key of ['kitchenSent', 'kitchenPrintedAt', 'paidAmount', 'split']) {
          delete order[key];
        }
      }
    });
    const { data } = await prepareRestore(file);
    expect(data.orders).toHaveLength(2);
    expect(data.orders![0]).toMatchObject({ kitchenSent: [], paidAmount: 0, split: null });
    expect(data.menuItems).toHaveLength(15);
    expect(await Dexie.exists('kasir-fnb-restore')).toBe(false);
  });
});

describe('reset', () => {
  it('transaksi saja', async () => {
    await fill();
    await resetData('transactions');
    expect(await db.orders.count()).toBe(0);
    expect(await db.payments.count()).toBe(0);
    expect(await db.orderLogs.count()).toBe(0);
    expect(await db.menuItems.count()).toBe(15);
    expect((await addToOrder({ tableId: 1 }, item)).orderNo).toMatch(/-001$/);
  });

  it('menu dan kategori; id menu tidak dipakai ulang', async () => {
    await fill();
    await resetData('menu');
    expect(await db.menuItems.count()).toBe(0);
    expect(await db.categories.count()).toBe(0);
    expect(await db.diningTables.count()).toBe(8);
    expect((await openOrderOfTable(2))?.items[0]?.name).toBe('Nasi');
    const id = await db.subcategories.add({ categoryId: 1, name: 'Baru', sortOrder: 1 });
    expect(id).toBeGreaterThan(6);
  });

  it('semua: kosong, tanpa data contoh, pengaturan bawaan, juga setelah dibuka ulang', async () => {
    await fill();
    await setSetting('storeName', 'Kopi Senja');
    await resetData('all');
    db.close();
    await db.open();
    expect((await dump()).flat()).toEqual([]);
    expect((await getSettings()).storeName).toBe('Kasir FnB');
  });
});

describe('pengingat', () => {
  const now = 100 * DAY;
  it.each([
    ['belum dipakai', null, undefined, null],
    ['baru dipakai 2 hari', null, now - 2 * DAY, null],
    ['dipakai 5 hari tanpa backup', null, now - 5 * DAY, 5],
    ['backup tepat 3 hari lalu', now - 3 * DAY, 0, null],
    ['backup 4 hari lalu', now - 4 * DAY, 0, 4],
  ])('%s', (_, last, first, expected) => {
    expect(backupOverdue(last, first, now)).toBe(expected);
  });
});
