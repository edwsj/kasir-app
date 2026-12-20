import { registerPlugin } from '@capacitor/core';
import { Share } from '@capacitor/share';

/** Sisi Android-nya: AppFilesPlugin.kt */
interface AppFilesPlugin {
  prepare(file: { name: string; text: string }): Promise<{ uri: string }>;
  save(file: { name: string; mime: string }): Promise<{ saved: boolean }>;
}

const AppFiles = registerPlugin<AppFilesPlugin>('AppFiles');

/** Buka pemilih lokasi Android. @returns false bila pengguna membatalkan */
export async function saveNativeFile(name: string, text: string, type: string): Promise<boolean> {
  await AppFiles.prepare({ name, text });
  const { saved } = await AppFiles.save({ name, mime: type.split(';')[0] ?? type });
  return saved;
}

/** Buka menu bagikan Android. @returns false bila pengguna membatalkan */
export async function shareNativeFile(name: string, text: string): Promise<boolean> {
  const { uri } = await AppFiles.prepare({ name, text });
  try {
    await Share.share({ files: [uri], title: name, dialogTitle: 'Kirim ke' });
    return true;
  } catch (e) {
    if (e instanceof Error && /cancel/i.test(e.message)) return false;
    throw e;
  }
}
