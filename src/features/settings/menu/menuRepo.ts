import { db, moveRow, nextSortOrder, type PrintTarget } from '@/db';
import { UserError } from '@/lib/errors';
import { cleanText, nameKey } from '@/lib/text';
import { codeKey, nextCode } from './menuCode';

export interface CategoryInput {
  id?: number;
  name: string;
  color: string;
  printTarget: PrintTarget;
}

export interface SubcategoryInput {
  id?: number;
  categoryId: number;
  name: string;
}

export interface MenuItemInput {
  id?: number;
  code: string;
  name: string;
  categoryId: number;
  subcategoryId: number | null;
  price: number;
  active: boolean;
  isFavorite: boolean;
  soldOutDate: string | null;
}

export async function loadCatalog() {
  const [categories, subcategories, menuItems] = await Promise.all([
    db.categories.orderBy('sortOrder').toArray(),
    db.subcategories.orderBy('sortOrder').toArray(),
    db.menuItems.orderBy('sortOrder').toArray(),
  ]);
  return { categories, subcategories, menuItems };
}

export type Catalog = Awaited<ReturnType<typeof loadCatalog>>;

/** Menu urut menurut kategori, sub kategori, lalu urutan menu. */
export function sortMenu({ categories, subcategories, menuItems }: Catalog) {
  const categoryRank = new Map(categories.map((c, i) => [c.id, i]));
  const subRank = new Map(subcategories.map((s, i) => [s.id, i]));
  const rank = (id: number | null, ranks: Map<number, number>) =>
    (id === null ? undefined : ranks.get(id)) ?? Number.MAX_SAFE_INTEGER;
  return [...menuItems].sort(
    (a, b) =>
      rank(a.categoryId, categoryRank) - rank(b.categoryId, categoryRank) ||
      rank(a.subcategoryId, subRank) - rank(b.subcategoryId, subRank) ||
      a.sortOrder - b.sortOrder,
  );
}

export async function saveCategory({ id, name, color, printTarget }: CategoryInput) {
  const clean = cleanText(name);
  if (!clean) throw new UserError('Nama kategori wajib diisi.');
  await db.transaction('rw', db.categories, async () => {
    const all = await db.categories.toArray();
    if (all.some((c) => c.id !== id && nameKey(c.name) === nameKey(clean))) {
      throw new UserError(`Kategori "${clean}" sudah ada.`);
    }
    if (id) await db.categories.update(id, { name: clean, color, printTarget });
    else {
      const sortOrder = nextSortOrder(all);
      await db.categories.add({ name: clean, color, printTarget, sortOrder });
    }
  });
}

export async function saveSubcategory({ id, categoryId, name }: SubcategoryInput) {
  const clean = cleanText(name);
  if (!clean) throw new UserError('Nama sub kategori wajib diisi.');
  await db.transaction('rw', db.subcategories, async () => {
    const siblings = await db.subcategories.where('categoryId').equals(categoryId).toArray();
    if (siblings.some((s) => s.id !== id && nameKey(s.name) === nameKey(clean))) {
      throw new UserError(`Sub kategori "${clean}" sudah ada di kategori ini.`);
    }
    if (id) await db.subcategories.update(id, { name: clean });
    else {
      const sortOrder = nextSortOrder(siblings);
      await db.subcategories.add({ categoryId, name: clean, sortOrder });
    }
  });
}

/**
 * Hapus kategori. Bila masih punya menu, `moveTo` wajib diisi: sub kategori dan menunya pindah ke
 * sana (sub kategori dengan nama sama digabung).
 */
export async function deleteCategory(id: number, moveTo?: number) {
  await db.transaction('rw', db.categories, db.subcategories, db.menuItems, async () => {
    if (moveTo === undefined) {
      if ((await db.menuItems.where('categoryId').equals(id).count()) > 0) {
        throw new UserError('Kategori ini masih punya menu.');
      }
      await db.subcategories.where('categoryId').equals(id).delete();
    } else {
      if (moveTo === id || !(await db.categories.get(moveTo))) {
        throw new UserError('Pilih kategori tujuan.');
      }
      const targets = await db.subcategories.where('categoryId').equals(moveTo).toArray();
      const subs = await db.subcategories.where('categoryId').equals(id).sortBy('sortOrder');
      let sortOrder = nextSortOrder(targets);
      for (const sub of subs) {
        const same = targets.find((t) => nameKey(t.name) === nameKey(sub.name));
        if (same) {
          await db.menuItems
            .where('subcategoryId')
            .equals(sub.id)
            .modify({ subcategoryId: same.id });
          await db.subcategories.delete(sub.id);
        } else {
          await db.subcategories.update(sub.id, { categoryId: moveTo, sortOrder: sortOrder++ });
        }
      }
      await db.menuItems.where('categoryId').equals(id).modify({ categoryId: moveTo });
    }
    await db.categories.delete(id);
  });
}

/** Hapus sub kategori; menunya pindah ke `moveTo` (null = tanpa sub kategori). */
export async function deleteSubcategory(id: number, moveTo?: number | null) {
  await db.transaction('rw', db.subcategories, db.menuItems, async () => {
    const items = db.menuItems.where('subcategoryId').equals(id);
    if (moveTo !== undefined) await items.modify({ subcategoryId: moveTo });
    else if ((await items.count()) > 0) throw new UserError('Sub kategori ini masih punya menu.');
    await db.subcategories.delete(id);
  });
}

export const moveCategory = (id: number, delta: -1 | 1) =>
  moveRow('categories', () => db.categories.orderBy('sortOrder').toArray(), id, delta);

export const moveSubcategory = (id: number, categoryId: number, delta: -1 | 1) =>
  moveRow(
    'subcategories',
    () => db.subcategories.where('categoryId').equals(categoryId).sortBy('sortOrder'),
    id,
    delta,
  );

export async function saveMenuItem({ id, ...input }: MenuItemInput) {
  const name = cleanText(input.name);
  if (!name) throw new UserError('Nama menu wajib diisi.');
  if (!Number.isSafeInteger(input.price) || input.price < 0) {
    throw new UserError('Harga tidak valid.');
  }
  await db.transaction('rw', db.categories, db.menuItems, async () => {
    const category = await db.categories.get(input.categoryId);
    if (!category) throw new UserError('Pilih kategori dulu.');
    const others = (await db.menuItems.toArray()).filter((m) => m.id !== id);
    const usedCodes = new Set(others.map((m) => codeKey(m.code)));
    const code = codeKey(input.code) || nextCode(category.name, usedCodes);
    if (usedCodes.has(code)) throw new UserError(`Kode ${code} sudah dipakai menu lain.`);
    const duplicate = others.some(
      (m) =>
        m.categoryId === input.categoryId &&
        m.subcategoryId === input.subcategoryId &&
        nameKey(m.name) === nameKey(name),
    );
    if (duplicate) throw new UserError(`"${name}" sudah ada di kategori ini.`);

    if (id) await db.menuItems.update(id, { ...input, name, code });
    else await db.menuItems.add({ ...input, name, code, sortOrder: nextSortOrder(others) });
  });
}
