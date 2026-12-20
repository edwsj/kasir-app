import { db, nextSortOrder, type MenuItem } from '@/db';
import { colorForIndex, guessPrintTarget } from '@/features/settings/menu/categoryStyle';
import { codeKey, nextCode } from '@/features/settings/menu/menuCode';
import { loadCatalog, type Catalog } from '@/features/settings/menu/menuRepo';
import { UserError } from '@/lib/errors';
import { nameKey } from '@/lib/text';
import type { MenuRow, ParsedMenu, RowError } from './menuCsv';

/** merge = tambah & perbarui; replace = menu yang tidak ada di file ikut dihapus. */
export type ImportMode = 'merge' | 'replace';

export interface PlanEntry {
  row: MenuRow;
  existing: MenuItem | null;
  /** Perubahan selain harga, siap tampil. Contoh: "nama: Teh → Teh Manis". */
  otherChanges: string[];
}

export interface ImportPlan {
  added: PlanEntry[];
  priceChanged: PlanEntry[];
  otherChanged: PlanEntry[];
  unchanged: PlanEntry[];
  removed: MenuItem[];
  errors: RowError[];
  newCategories: string[];
}

const fullKey = (category: string, subcategory: string, name: string) =>
  [category, subcategory, name].map(nameKey).join('\n');

/** Bandingkan isi file dengan menu saat ini, tanpa menyimpan apa pun. */
export function buildImportPlan(
  parsed: ParsedMenu,
  catalog: Catalog,
  mode: ImportMode,
): ImportPlan {
  const categoryName = new Map(catalog.categories.map((c) => [c.id, c.name]));
  const subName = new Map(catalog.subcategories.map((s) => [s.id, s.name]));
  const categoryOf = (m: MenuItem) => categoryName.get(m.categoryId) ?? '';
  const subOf = (m: MenuItem) =>
    m.subcategoryId === null ? '' : (subName.get(m.subcategoryId) ?? '');

  const byCode = new Map<string, MenuItem>();
  const byName = new Map<string, MenuItem>();
  for (const item of catalog.menuItems) {
    if (item.code) byCode.set(codeKey(item.code), item);
    byName.set(fullKey(categoryOf(item), subOf(item), item.name), item);
  }
  const fileCodes = new Set(parsed.rows.map((r) => r.code).filter(Boolean));

  const plan: ImportPlan = {
    added: [],
    priceChanged: [],
    otherChanged: [],
    unchanged: [],
    removed: [],
    errors: [...parsed.errors],
    newCategories: [],
  };
  const seenCodes = new Map<string, number>();
  const seenNames = new Map<string, number>();
  const matched = new Set<number>();
  const knownCategories = new Set(catalog.categories.map((c) => nameKey(c.name)));

  for (const row of parsed.rows) {
    const key = fullKey(row.category, row.subcategory, row.name);
    const fail = (reason: string) => plan.errors.push({ line: row.line, label: row.name, reason });

    const codeLine = row.code ? seenCodes.get(row.code) : undefined;
    if (codeLine) {
      fail(`kode ${row.code} sudah dipakai di baris ${codeLine}`);
      continue;
    }
    const nameLine = seenNames.get(key);
    if (nameLine) {
      fail(`menu yang sama sudah ada di baris ${nameLine}`);
      continue;
    }

    let existing = row.code ? byCode.get(row.code) : byName.get(key);
    if (!existing && row.code) {
      // Kode di file belum dikenal tetapi menunya sudah ada: kodenya yang diganti, supaya tidak
      // muncul menu kembar. Dilewati bila kode lamanya dipakai baris lain.
      const sameName = byName.get(key);
      if (sameName && !fileCodes.has(codeKey(sameName.code))) existing = sameName;
    }
    if (existing && matched.has(existing.id)) {
      fail('menu yang sama sudah diubah oleh baris lain');
      continue;
    }
    if (row.code) seenCodes.set(row.code, row.line);
    seenNames.set(key, row.line);

    if (!knownCategories.has(nameKey(row.category))) {
      knownCategories.add(nameKey(row.category));
      plan.newCategories.push(row.category);
    }

    if (!existing) {
      plan.added.push({ row, existing: null, otherChanges: [] });
      continue;
    }
    matched.add(existing.id);

    const otherChanges: string[] = [];
    const note = (label: string, before: string, after: string) =>
      otherChanges.push(`${label}: ${before || '(kosong)'} → ${after || '(kosong)'}`);
    const category = categoryOf(existing);
    const sub = subOf(existing);
    if (existing.name !== row.name) note('nama', existing.name, row.name);
    if (nameKey(category) !== nameKey(row.category)) note('kategori', category, row.category);
    if (nameKey(sub) !== nameKey(row.subcategory)) note('sub kategori', sub, row.subcategory);
    if (row.code && codeKey(existing.code) !== row.code) note('kode', existing.code, row.code);
    if (row.active !== undefined && row.active !== existing.active) {
      otherChanges.push(row.active ? 'diaktifkan lagi' : 'dinonaktifkan');
    }

    const entry = { row, existing, otherChanges };
    if (existing.price !== row.price) plan.priceChanged.push(entry);
    else if (otherChanges.length > 0) plan.otherChanged.push(entry);
    else plan.unchanged.push(entry);
  }

  if (mode === 'replace') plan.removed = catalog.menuItems.filter((m) => !matched.has(m.id));
  plan.errors.sort((a, b) => a.line - b.line);
  return plan;
}

export const countChanges = (plan: ImportPlan) =>
  plan.added.length + plan.priceChanged.length + plan.otherChanged.length + plan.removed.length;

/** Alasan rencana ini tidak boleh disimpan, atau null bila boleh. */
export function blockedReason(plan: ImportPlan, mode: ImportMode): string | null {
  if (mode === 'replace' && plan.errors.length > 0) {
    return 'Perbaiki dulu baris yang error. Di mode ini, menu yang gagal dibaca akan ikut terhapus.';
  }
  if (countChanges(plan) === 0) return 'Tidak ada perubahan untuk disimpan.';
  return null;
}

/**
 * Terapkan import dalam satu transaksi. Rencana dihitung ulang dari isi database saat itu, jadi
 * hasilnya tetap benar walaupun menu berubah setelah preview dibuka.
 */
export async function applyImport(parsed: ParsedMenu, mode: ImportMode): Promise<ImportPlan> {
  return db.transaction('rw', db.categories, db.subcategories, db.menuItems, async () => {
    const catalog = await loadCatalog();
    const plan = buildImportPlan(parsed, catalog, mode);
    const blocked = blockedReason(plan, mode);
    if (blocked) throw new UserError(blocked);

    const categoryIds = new Map(catalog.categories.map((c) => [nameKey(c.name), c.id]));
    const subKey = (categoryId: number, name: string) => `${categoryId}\n${nameKey(name)}`;
    const subIds = new Map(catalog.subcategories.map((s) => [subKey(s.categoryId, s.name), s.id]));
    let categoryOrder = nextSortOrder(catalog.categories);
    let subOrder = nextSortOrder(catalog.subcategories);

    const usedCodes = new Set([
      ...catalog.menuItems.map((m) => codeKey(m.code)),
      ...parsed.rows.map((r) => r.code),
    ]);
    // Mode "ganti semua" mengikuti urutan baris di file, jadi menu yang tetap pun ditulis ulang.
    const entries = [
      ...plan.added,
      ...plan.priceChanged,
      ...plan.otherChanged,
      ...(mode === 'replace' ? plan.unchanged : []),
    ].sort((a, b) => a.row.line - b.row.line);

    // Buat dulu kategori & sub kategori yang kurang. `await` hanya dipakai saat menulis: rangkaian
    // await tanpa operasi database bisa membuat IndexedDB menutup transaksi sebelum selesai.
    for (const { row } of entries) {
      let categoryId = categoryIds.get(nameKey(row.category));
      if (categoryId === undefined) {
        categoryId = await db.categories.add({
          name: row.category,
          color: colorForIndex(categoryIds.size),
          printTarget: guessPrintTarget(row.category),
          sortOrder: categoryOrder++,
        });
        categoryIds.set(nameKey(row.category), categoryId);
      }
      const key = subKey(categoryId, row.subcategory);
      if (row.subcategory && !subIds.has(key)) {
        const sub = { categoryId, name: row.subcategory, sortOrder: subOrder++ };
        subIds.set(key, await db.subcategories.add(sub));
      }
    }

    const updated: MenuItem[] = [];
    const created: Omit<MenuItem, 'id'>[] = [];
    let itemOrder = nextSortOrder(catalog.menuItems);
    for (const { row, existing } of entries) {
      const categoryId = categoryIds.get(nameKey(row.category))!;
      const subcategoryId = subIds.get(subKey(categoryId, row.subcategory)) ?? null;
      const fields = { categoryId, subcategoryId, name: row.name, price: row.price };
      const sortOrder = mode === 'replace' || !existing ? itemOrder++ : existing.sortOrder;
      if (existing) {
        const code = row.code || existing.code;
        const active = row.active ?? existing.active;
        updated.push({ ...existing, ...fields, code, active, sortOrder });
      } else {
        const code = row.code || nextCode(row.category, usedCodes);
        usedCodes.add(code);
        created.push({
          ...fields,
          code,
          active: row.active ?? true,
          isFavorite: false,
          soldOutDate: null,
          sortOrder,
        });
      }
    }
    await db.menuItems.bulkPut(updated);
    await db.menuItems.bulkAdd(created);

    if (mode === 'replace') {
      await db.menuItems.bulkDelete(plan.removed.map((m) => m.id));
      await removeEmptied(catalog);
      await orderByFirstItem();
    }
    return plan;
  });
}

/** Urutkan kategori & sub kategori menurut kemunculan pertamanya; yang kosong ditaruh di akhir. */
async function orderByFirstItem() {
  const { categories, subcategories, menuItems } = await loadCatalog();
  const renumber = <T extends { id: number }>(rows: T[], ids: (number | null)[]) => {
    const rank = new Map([...new Set(ids)].map((id, i) => [id, i]));
    return [...rows]
      .sort((a, b) => (rank.get(a.id) ?? rows.length) - (rank.get(b.id) ?? rows.length))
      .map((row, i) => ({ ...row, sortOrder: i + 1 }));
  };
  await db.categories.bulkPut(
    renumber(
      categories,
      menuItems.map((m) => m.categoryId),
    ),
  );
  await db.subcategories.bulkPut(
    renumber(
      subcategories,
      menuItems.map((m) => m.subcategoryId),
    ),
  );
}

/** Buang kategori & sub kategori yang tadinya berisi menu dan kini kosong. */
async function removeEmptied(before: Catalog) {
  const now = await db.menuItems.toArray();
  const usedCategories = new Set(now.map((m) => m.categoryId));
  const usedSubs = new Set(now.map((m) => m.subcategoryId));
  const categoryIds = new Set(before.menuItems.map((m) => m.categoryId));
  const subIds = new Set(before.menuItems.flatMap((m) => m.subcategoryId ?? []));

  const emptyCategories = [...categoryIds].filter((id) => !usedCategories.has(id));
  await db.subcategories.bulkDelete([...subIds].filter((id) => !usedSubs.has(id)));
  await db.subcategories.where('categoryId').anyOf(emptyCategories).delete();
  await db.categories.bulkDelete(emptyCategories);
}
