import { db } from './db';
import { DEFAULT_SETTINGS } from './defaults';
import type { SettingKey, SettingsMap } from './types';

/** Semua pengaturan; kunci yang belum tersimpan memakai nilai bawaan. */
export async function getSettings(): Promise<SettingsMap> {
  const rows = await db.settings.toArray();
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

export async function setSetting<K extends SettingKey>(key: K, value: SettingsMap[K]) {
  await db.settings.put({ key, value });
}
