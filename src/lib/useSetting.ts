import { useLiveQuery } from 'dexie-react-hooks';
import { getSettings, type SettingKey, type SettingsMap } from '@/db';

/** Satu pengaturan, ikut berubah saat disimpan. undefined hanya sesaat sebelum terbaca. */
export const useSetting = <K extends SettingKey>(key: K): SettingsMap[K] | undefined =>
  useLiveQuery(async () => (await getSettings())[key], [key]);
