import { db, moveRow, nextSortOrder } from '@/db';
import { UserError } from '@/lib/errors';
import { cleanText, nameKey } from '@/lib/text';

export interface AreaInput {
  id?: number;
  name: string;
}

export interface TableInput {
  id?: number;
  name: string;
  areaId: number;
  active: boolean;
}

export async function saveArea({ id, name }: AreaInput) {
  const clean = cleanText(name);
  if (!clean) throw new UserError('Nama area wajib diisi.');
  await db.transaction('rw', db.areas, async () => {
    const areas = await db.areas.toArray();
    if (areas.some((a) => a.id !== id && nameKey(a.name) === nameKey(clean))) {
      throw new UserError(`Area "${clean}" sudah ada.`);
    }
    if (id) await db.areas.update(id, { name: clean });
    else await db.areas.add({ name: clean, sortOrder: nextSortOrder(areas) });
  });
}

export async function deleteArea(id: number) {
  await db.transaction('rw', db.areas, db.diningTables, async () => {
    const count = await db.diningTables.where('areaId').equals(id).count();
    if (count > 0) {
      throw new UserError(`Masih ada ${count} meja di area ini. Pindahkan atau hapus dulu.`);
    }
    await db.areas.delete(id);
  });
}

/** Meja terisi = punya pesanan yang masih terbuka. */
const isOccupied = async (tableId: number) =>
  (await db.orders.where('[status+tableId]').equals(['open', tableId]).count()) > 0;

export async function saveTable({ id, name, areaId, active }: TableInput) {
  const clean = cleanText(name);
  if (!clean) throw new UserError('Nama meja wajib diisi.');
  await db.transaction('rw', db.diningTables, db.orders, async () => {
    const siblings = await db.diningTables.where('areaId').equals(areaId).toArray();
    if (siblings.some((t) => t.id !== id && nameKey(t.name) === nameKey(clean))) {
      throw new UserError(`"${clean}" sudah ada di area ini.`);
    }
    if (!id) {
      const sortOrder = nextSortOrder(siblings);
      await db.diningTables.add({ name: clean, areaId, active, sortOrder });
      return;
    }
    if (!active && (await isOccupied(id))) {
      throw new UserError('Meja sedang terisi, belum bisa dinonaktifkan.');
    }
    const current = await db.diningTables.get(id);
    const sortOrder = current?.areaId === areaId ? current.sortOrder : nextSortOrder(siblings);
    await db.diningTables.update(id, { name: clean, areaId, active, sortOrder });
  });
}

export async function deleteTable(id: number) {
  await db.transaction('rw', db.diningTables, db.orders, async () => {
    if (await isOccupied(id)) {
      throw new UserError('Meja sedang terisi, belum bisa dihapus.');
    }
    await db.diningTables.delete(id);
  });
}

export const moveArea = (id: number, delta: -1 | 1) =>
  moveRow('areas', () => db.areas.orderBy('sortOrder').toArray(), id, delta);

export const moveTable = (id: number, areaId: number, delta: -1 | 1) =>
  moveRow(
    'diningTables',
    () => db.diningTables.where('areaId').equals(areaId).sortBy('sortOrder'),
    id,
    delta,
  );

/** Area beserta mejanya, sudah urut. */
export async function loadAreasWithTables() {
  const [areas, tables] = await Promise.all([
    db.areas.orderBy('sortOrder').toArray(),
    db.diningTables.orderBy('sortOrder').toArray(),
  ]);
  return areas.map((area) => ({ ...area, tables: tables.filter((t) => t.areaId === area.id) }));
}
