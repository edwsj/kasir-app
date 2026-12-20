import type { Transaction } from 'dexie';
import { DEFAULT_SETTINGS } from './defaults';
import { SEED_AREAS, SEED_MENU } from './seedData';
import type { Area, Category, DiningTable, MenuItem, SettingKey, Subcategory } from './types';

/** Susun baris seed. Id ditulis eksplisit; auto-increment melanjutkan dari id terbesar. */
export function buildSeed() {
  const areas: Area[] = [];
  const diningTables: DiningTable[] = [];
  const categories: Category[] = [];
  const subcategories: Subcategory[] = [];
  const menuItems: MenuItem[] = [];

  for (const { name, tables } of SEED_AREAS) {
    const areaId = areas.length + 1;
    areas.push({ id: areaId, name, sortOrder: areaId });
    for (const tableName of tables) {
      const id = diningTables.length + 1;
      diningTables.push({ id, name: tableName, areaId, sortOrder: id, active: true });
    }
  }

  for (const { name, codePrefix, color, printTarget, subcategories: subs } of SEED_MENU) {
    const categoryId = categories.length + 1;
    categories.push({ id: categoryId, name, color, printTarget, sortOrder: categoryId });
    let codeNo = 0;
    for (const sub of subs) {
      const subcategoryId = subcategories.length + 1;
      subcategories.push({
        id: subcategoryId,
        categoryId,
        name: sub.name,
        sortOrder: subcategoryId,
      });
      for (const [itemName, price] of sub.items) {
        const id = menuItems.length + 1;
        codeNo += 1;
        menuItems.push({
          id,
          code: `${codePrefix}${String(codeNo).padStart(3, '0')}`,
          categoryId,
          subcategoryId,
          name: itemName,
          price,
          active: true,
          isFavorite: false,
          soldOutDate: null,
          sortOrder: id,
        });
      }
    }
  }

  return { areas, diningTables, categories, subcategories, menuItems };
}

export async function seedDatabase(tx: Transaction): Promise<void> {
  const seed = buildSeed();
  const settings = (Object.keys(DEFAULT_SETTINGS) as SettingKey[]).map((key) => ({
    key,
    value: DEFAULT_SETTINGS[key],
  }));
  await Promise.all([
    tx.table('settings').bulkAdd(settings),
    tx.table('areas').bulkAdd(seed.areas),
    tx.table('diningTables').bulkAdd(seed.diningTables),
    tx.table('categories').bulkAdd(seed.categories),
    tx.table('subcategories').bulkAdd(seed.subcategories),
    tx.table('menuItems').bulkAdd(seed.menuItems),
  ]);
}
