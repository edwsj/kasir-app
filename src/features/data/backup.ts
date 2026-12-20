import type { Table } from 'dexie';
import {
  db,
  DEFAULT_SETTINGS,
  KasirDB,
  SCHEMA_VERSION,
  setSetting,
  type Order,
  type SettingKey,
} from '@/db';
import { dateStamp } from '@/lib/date';
import { UserError } from '@/lib/errors';

const APP_ID = 'kasir-fnb';

type Row = Record<string, unknown>;
export type BackupData = Record<string, Row[]>;

export interface Backup {
  app: typeof APP_ID;
  schemaVersion: number;
  /** ISO 8601 */
  exportedAt: string;
  data: BackupData;
}

// ---------- Gambar ↔ base64 ----------

interface EncodedBlob {
  $blob: string;
  type: string;
}

async function encodeBlob(blob: Blob): Promise<EncodedBlob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  // Dipotong karena jumlah argumen fungsi ada batasnya.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { $blob: btoa(binary), type: blob.type };
}

const isEncodedBlob = (value: unknown): value is EncodedBlob =>
  typeof value === 'object' && value !== null && '$blob' in value;

function decodeBlob({ $blob, type }: EncodedBlob): Blob {
  const bytes = Uint8Array.from(atob($blob), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type });
}

// ---------- Buat ----------

/** Isi semua tabel pada satu saat yang sama. Blob hanya ada di tabel settings. */
export async function createBackup(now = new Date()): Promise<Backup> {
  const tables = db.tables;
  const rows = await db.transaction('r', tables, () =>
    Promise.all(tables.map((t) => t.toArray() as Promise<Row[]>)),
  );
  return encodeBackup(Object.fromEntries(tables.map((t, i) => [t.name, rows[i] ?? []])), now);
}

export async function encodeBackup(data: BackupData, now: Date): Promise<Backup> {
  const settings = await Promise.all(
    (data.settings ?? []).map(async (row) =>
      row.value instanceof Blob ? { ...row, value: await encodeBlob(row.value) } : row,
    ),
  );
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    data: { ...data, settings },
  };
}

/** "kasir-backup-20261220-1705.json" */
export function backupFilename(now = new Date()): string {
  const time = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, '0')).join('');
  return `kasir-backup-${dateStamp(now)}-${time}.json`;
}

// ---------- Baca & periksa ----------

type FieldType = 'number' | 'string' | 'boolean' | 'array';

/** Kolom yang harus ada supaya aplikasi tidak rusak oleh file yang cacat. */
const REQUIRED: Record<string, Record<string, FieldType>> = {
  settings: { key: 'string' },
  areas: { id: 'number', name: 'string', sortOrder: 'number' },
  diningTables: { id: 'number', name: 'string', areaId: 'number', sortOrder: 'number' },
  categories: { id: 'number', name: 'string', sortOrder: 'number', color: 'string' },
  subcategories: { id: 'number', categoryId: 'number', name: 'string', sortOrder: 'number' },
  menuItems: {
    id: 'number',
    code: 'string',
    categoryId: 'number',
    name: 'string',
    price: 'number',
    active: 'boolean',
    sortOrder: 'number',
  },
  orders: {
    id: 'number',
    orderNo: 'string',
    type: 'string',
    status: 'string',
    tableNameSnapshot: 'string',
    customerName: 'string',
    items: 'array',
    kitchenSent: 'array',
    subtotal: 'number',
    grandTotal: 'number',
    paidAmount: 'number',
    createdAt: 'number',
  },
  payments: { id: 'number', orderId: 'number', method: 'string', amount: 'number' },
  orderLogs: { id: 'number', orderId: 'number', action: 'string', at: 'number' },
};
const LINE_FIELDS: Record<string, FieldType> = {
  lineId: 'string',
  name: 'string',
  price: 'number',
  qty: 'number',
  note: 'string',
};

const hasType = (value: unknown, type: FieldType) =>
  type === 'array'
    ? Array.isArray(value)
    : type === 'number'
      ? Number.isFinite(value)
      : typeof value === type;

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const matches = (value: unknown, fields: Record<string, FieldType>) =>
  isRow(value) && Object.entries(fields).every(([key, type]) => hasType(value[key], type));

const damaged = (detail: string) =>
  new UserError(`File backup rusak atau tidak lengkap (${detail}). Data di HP ini tidak diubah.`);

/** Periksa amplopnya saja; isi tabel diperiksa setelah dinaikkan ke skema sekarang. */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\ufeff/, ''));
  } catch {
    throw new UserError('Ini bukan file backup, atau filenya terpotong saat dikirim.');
  }
  if (!isRow(raw) || raw.app !== APP_ID) {
    throw new UserError('Ini bukan file backup Kasir FnB.');
  }
  const { schemaVersion, exportedAt, data } = raw;
  if (!Number.isInteger(schemaVersion) || (schemaVersion as number) < 1) {
    throw damaged('versi');
  }
  if ((schemaVersion as number) > SCHEMA_VERSION) {
    throw new UserError(
      'File ini dibuat oleh versi aplikasi yang lebih baru. Perbarui aplikasinya dulu.',
    );
  }
  if (typeof exportedAt !== 'string' || Number.isNaN(Date.parse(exportedAt))) {
    throw damaged('tanggal');
  }
  if (!isRow(data)) throw damaged('data');
  for (const table of Object.keys(REQUIRED)) {
    const rows = data[table];
    if (!Array.isArray(rows) || !rows.every(isRow)) throw damaged(table);
  }
  return {
    app: APP_ID,
    schemaVersion: schemaVersion as number,
    exportedAt,
    data: data as BackupData,
  };
}

const MIGRATION_DB = 'kasir-fnb-restore';

/**
 * Backup lama dinaikkan dengan upgrade Dexie yang sama seperti database asli: datanya ditaruh di
 * database sementara versi lama, lalu dibuka dengan skema sekarang. Jadi tidak ada aturan migrasi
 * kedua yang harus dijaga.
 */
async function migrate(data: BackupData, from: number): Promise<BackupData> {
  if (from === SCHEMA_VERSION) return data;
  const old = new KasirDB(MIGRATION_DB, { version: from, seed: false });
  const current = new KasirDB(MIGRATION_DB, { seed: false });
  try {
    await old.delete();
    await old.open();
    await old.transaction('rw', old.tables, () =>
      Promise.all(old.tables.map((t) => t.bulkAdd(data[t.name] ?? []))),
    );
    old.close();
    await current.open();
    const rows = await Promise.all(current.tables.map((t) => t.toArray() as Promise<Row[]>));
    return Object.fromEntries(current.tables.map((t, i) => [t.name, rows[i] ?? []]));
  } catch (e) {
    console.error(e);
    throw damaged('versi lama');
  } finally {
    old.close();
    await current.delete();
  }
}

/** Pengaturan yang tidak dikenal atau salah jenis dibuang; nilai bawaan menggantikannya. */
function cleanSettings(rows: Row[]): Row[] {
  return rows.filter(({ key, value }) => {
    if (!Object.hasOwn(DEFAULT_SETTINGS, String(key))) return false;
    if (key === 'qrisImage') return value === null || value instanceof Blob;
    const initial = DEFAULT_SETTINGS[key as SettingKey];
    if (key === 'lastBackupAt') return value === null || Number.isFinite(value);
    if (initial === null) return value === null || isRow(value);
    return Array.isArray(initial)
      ? Array.isArray(value) && value.every((v) => typeof v === 'string')
      : typeof value === typeof initial;
  });
}

function validate(data: BackupData) {
  for (const [table, fields] of Object.entries(REQUIRED)) {
    const rows = data[table] ?? [];
    if (!rows.every((row) => matches(row, fields))) throw damaged(table);
    const keys = new Set(rows.map((row) => row.id ?? row.key));
    if (keys.size !== rows.length) throw damaged(`${table} ganda`);
  }
  for (const order of data.orders ?? []) {
    if (!(order.items as unknown[]).every((line) => matches(line, LINE_FIELDS))) {
      throw damaged('item order');
    }
  }
}

export interface RestoreSummary {
  exportedAt: number;
  storeName: string;
  menus: number;
  categories: number;
  tables: number;
  orders: number;
  openOrders: number;
  hasQris: boolean;
  /** Waktu order pertama dan terakhir dibuat. */
  period: { first: number; last: number } | null;
}

export interface PreparedRestore {
  data: BackupData;
  summary: RestoreSummary;
}

/** Baca file sampai siap ditulis. Belum ada yang berubah di database. */
export async function prepareRestore(text: string): Promise<PreparedRestore> {
  const backup = parseBackup(text);
  let settings: Row[];
  try {
    settings = (backup.data.settings ?? []).map((row) =>
      isEncodedBlob(row.value) ? { ...row, value: decodeBlob(row.value) } : row,
    );
  } catch {
    throw damaged('gambar QRIS');
  }
  const data = await migrate({ ...backup.data, settings }, backup.schemaVersion);
  data.settings = cleanSettings(data.settings ?? []);
  validate(data);
  return { data, summary: summarize(data, Date.parse(backup.exportedAt)) };
}

function summarize(data: BackupData, exportedAt: number): RestoreSummary {
  const orders = data.orders as unknown as Order[];
  const setting = (key: SettingKey) => data.settings?.find((row) => row.key === key)?.value;
  const count = (table: string) => data[table]?.length ?? 0;
  return {
    exportedAt,
    storeName: String(setting('storeName') ?? DEFAULT_SETTINGS.storeName),
    menus: count('menuItems'),
    categories: count('categories'),
    tables: count('diningTables'),
    orders: orders.length,
    openOrders: orders.filter((o) => o.status === 'open').length,
    hasQris: setting('qrisImage') instanceof Blob,
    period: orders.length
      ? orders.reduce(
          (p, o) => ({
            first: Math.min(p.first, o.createdAt),
            last: Math.max(p.last, o.createdAt),
          }),
          { first: Infinity, last: 0 },
        )
      : null,
  };
}

/**
 * Ganti seluruh isi database dalam satu transaksi: bila gagal di tengah, data lama tetap utuh.
 * Printer milik HP ini dipertahankan, karena id Bluetooth berbeda di setiap HP.
 */
export async function applyRestore({ data, summary }: PreparedRestore) {
  await db.transaction('rw', db.tables, async () => {
    const printer = await db.settings.get('printerDevice');
    for (const table of db.tables as Table<Row>[]) {
      await table.clear();
      await table.bulkAdd(data[table.name] ?? []);
    }
    if (printer?.value) await db.settings.put(printer);
    await setSetting('lastBackupAt', summary.exportedAt);
  });
}

// ---------- Reset ----------

export type ResetMode = 'transactions' | 'menu' | 'all';

/**
 * Nomor id tidak mulai lagi dari 1, jadi menu baru tidak pernah tertukar dengan menu lama yang
 * masih tercatat di transaksi.
 */
export async function resetData(mode: ResetMode) {
  const tables = {
    transactions: [db.orders, db.payments, db.orderLogs],
    menu: [db.categories, db.subcategories, db.menuItems],
    all: db.tables,
  }[mode] as Table[];
  await db.transaction('rw', tables, () => Promise.all(tables.map((t) => t.clear())));
}

/** Isi HP ini sekarang, untuk dibandingkan sebelum ditimpa atau dihapus. */
export async function countData() {
  const [menus, orders, openOrders] = await Promise.all([
    db.menuItems.count(),
    db.orders.count(),
    db.orders.where('status').equals('open').count(),
  ]);
  return { menus, orders, openOrders };
}

// ---------- Pengingat ----------

export const DAY = 86_400_000;
const REMIND_AFTER = 3 * DAY;

/**
 * Jumlah hari tanpa backup bila sudah waktunya diingatkan, selain itu null. Sebelum backup
 * pertama, dihitung dari order pertama: aplikasi yang belum dipakai tidak perlu diingatkan.
 */
export function backupOverdue(
  lastBackupAt: number | null,
  firstOrderAt: number | undefined,
  now: number,
): number | null {
  const since = lastBackupAt ?? firstOrderAt;
  if (firstOrderAt === undefined || since === undefined) return null;
  const elapsed = now - since;
  return elapsed > REMIND_AFTER ? Math.floor(elapsed / DAY) : null;
}
