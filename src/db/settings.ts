import { db } from './db';
import { DEFAULT_SETTINGS } from './defaults';
import type { Order, SettingKey, SettingsMap } from './types';

/** Semua pengaturan; kunci yang belum tersimpan memakai nilai bawaan. */
export async function getSettings(): Promise<SettingsMap> {
  const rows = await db.settings.toArray();
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

/** Tarif yang dipakai menghitung order, dalam bentuk kolom order. */
export async function getPricingSettings(): Promise<
  Pick<Order, 'taxRate' | 'serviceRate' | 'taxInclusive' | 'rounding'>
> {
  const s = await getSettings();
  return {
    taxRate: s.taxEnabled ? s.taxRate : 0,
    serviceRate: s.serviceEnabled ? s.serviceRate : 0,
    taxInclusive: s.taxInclusive,
    rounding: { step: s.roundingStep, mode: s.roundingMode },
  };
}

export async function setSetting<K extends SettingKey>(key: K, value: SettingsMap[K]) {
  await db.settings.put({ key, value });
}
