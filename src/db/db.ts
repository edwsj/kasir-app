import Dexie, { type EntityTable } from 'dexie';
import { DEFAULT_SETTINGS } from './defaults';
import { seedDatabase } from './seed';
import { dateStamp } from '@/lib/date';
import type {
  Area,
  Category,
  DiningTable,
  MenuItem,
  Order,
  OrderLog,
  Payment,
  SettingRow,
  Subcategory,
} from './types';

/** Naikkan bersama setiap version baru. Ikut tertulis di file backup. */
export const SCHEMA_VERSION = 6;

export class KasirDB extends Dexie {
  settings!: EntityTable<SettingRow, 'key'>;
  areas!: EntityTable<Area, 'id'>;
  /** Tabel "tables" di skema; `Dexie.tables` sudah dipakai Dexie sendiri. */
  diningTables!: EntityTable<DiningTable, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  subcategories!: EntityTable<Subcategory, 'id'>;
  menuItems!: EntityTable<MenuItem, 'id'>;
  orders!: EntityTable<Order, 'id'>;
  payments!: EntityTable<Payment, 'id'>;
  orderLogs!: EntityTable<OrderLog, 'id'>;

  constructor(
    name = 'kasir-fnb',
    { version = SCHEMA_VERSION, seed = true }: { version?: number; seed?: boolean } = {},
  ) {
    super(name);
    // `version` di bawah SCHEMA_VERSION hanya dipakai untuk menaikkan backup lama (backup.ts).
    const since = (n: number) => (n <= version ? this.version(n) : undefined);

    // Hanya kolom yang di-index yang ditulis di sini. Boolean (active, isFavorite) tidak bisa
    // di-index oleh IndexedDB, jadi disaring di memori. Cara menambah versi: docs/migrasi-data.md.
    since(1)?.stores({
      settings: 'key',
      areas: '++id, sortOrder',
      diningTables: '++id, areaId, sortOrder',
      categories: '++id, sortOrder',
      subcategories: '++id, categoryId, sortOrder',
      menuItems: '++id, code, categoryId, subcategoryId, sortOrder',
      orders: '++id, &orderNo, status, tableId, createdAt, paidAt, [status+tableId]',
      payments: '++id, orderId, paidAt',
      orderLogs: '++id, orderId, at',
    });

    // Versi 2: "habis" menjadi status harian. Dulu tombol Habis memakai active=false, jadi menu
    // itu dianggap habis hari ini dan pulih besok.
    since(2)?.upgrade((tx) =>
      tx
        .table<MenuItem>('menuItems')
        .toCollection()
        .modify((item) => {
          item.soldOutDate = item.active ? null : dateStamp();
          item.active = true;
        }),
    );

    // Versi 3: preset catatan bawaan diganti. Preset yang sudah diubah pengguna tidak disentuh.
    since(3)?.upgrade((tx) =>
      tx
        .table<SettingRow>('settings')
        .toCollection()
        .modify((row) => {
          const old = ['Pedas', 'Tidak pedas', 'Tanpa es', 'Sedikit gula', 'Dibungkus'];
          if (row.key === 'notePresets' && String(row.value) === String(old)) {
            row.value = DEFAULT_SETTINGS.notePresets;
          }
        }),
    );

    // Versi 4: catatan cetak dapur pindah dari tiap baris ke order (lihat Order.kitchenSent).
    since(4)?.upgrade((tx) =>
      tx
        .table<Order>('orders')
        .toCollection()
        .modify((order) => {
          order.kitchenSent = [];
          order.kitchenPrintedAt = null;
          for (const line of order.items) {
            delete (line as Partial<Record<'kitchenPrintedQty', number>>).kitchenPrintedQty;
          }
        }),
    );

    // Versi 5: pembayaran dan split bill. Belum ada pembayaran di versi sebelumnya.
    since(5)?.upgrade((tx) =>
      tx
        .table<Order>('orders')
        .toCollection()
        .modify((order) => {
          order.paidAmount = 0;
          order.split = null;
        }),
    );

    // Versi 6: index voidedAt untuk riwayat dan laporan pembatalan.
    since(6)?.stores({
      orders: '++id, &orderNo, status, tableId, createdAt, paidAt, voidedAt, [status+tableId]',
    });

    // "populate" hanya jalan sekali, saat database pertama kali dibuat, dan ikut transaksi
    // pembuatannya. Data yang kemudian dihapus pengguna tidak akan muncul lagi.
    if (seed) this.on('populate', (tx) => seedDatabase(tx));
  }
}

export const db = new KasirDB();
