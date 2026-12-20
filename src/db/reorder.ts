import { db } from './db';

type SortableTable = 'areas' | 'diningTables' | 'categories' | 'subcategories';

/**
 * Geser satu baris ke atas (-1) atau ke bawah (+1) di antara saudaranya, lalu nomori ulang 1..n.
 * `siblings` dibaca di dalam transaksi supaya ketukan cepat beruntun tidak saling menimpa.
 */
export async function moveRow(
  tableName: SortableTable,
  siblings: () => Promise<{ id: number; sortOrder: number }[]>,
  id: number,
  delta: -1 | 1,
): Promise<void> {
  const table = db.table(tableName);
  await db.transaction('rw', table, async () => {
    const rows = await siblings();
    const from = rows.findIndex((r) => r.id === id);
    const moved = rows[from];
    const other = rows[from + delta];
    if (!moved || !other) return;
    rows[from] = other;
    rows[from + delta] = moved;
    await table.bulkPut(rows.map((row, i) => ({ ...row, sortOrder: i + 1 })));
  });
}

export const nextSortOrder = (rows: { sortOrder: number }[]) =>
  rows.reduce((max, r) => Math.max(max, r.sortOrder), 0) + 1;
