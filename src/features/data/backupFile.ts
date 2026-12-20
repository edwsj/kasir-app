import { setSetting } from '@/db';
import { showToast } from '@/components/ui';
import { downloadText } from '@/lib/download';
import { errorMessage } from '@/lib/errors';
import { shareNativeFile } from '@/lib/nativeFiles';
import { isNative } from '@/lib/platform';
import { backupFilename, createBackup } from './backup';

type ShareResult = 'shared' | 'cancelled' | 'failed';

/**
 * Chrome menolak membagikan file .json, jadi yang dibagikan berakhiran .json.txt dengan isi yang
 * sama. Restore menerima keduanya. APK tidak punya batasan ini.
 */
const shareable = (name: string, text: string) =>
  new File([text], `${name}.txt`, { type: 'text/plain' });

export const canShareFiles = () =>
  isNative ||
  (typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [shareable('tes.json', '{}')] }));

async function share(name: string, text: string): Promise<ShareResult> {
  try {
    if (isNative) return (await shareNativeFile(name, text)) ? 'shared' : 'cancelled';
    await navigator.share({ files: [shareable(name, text)], title: `${name}.txt` });
    return 'shared';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    // Mis. izin ketukan sudah kedaluwarsa karena datanya banyak.
    console.warn('Gagal membagikan backup', e);
    return 'failed';
  }
}

/**
 * Buat backup lalu bagikan; bila tidak bisa, simpan sebagai file.
 * @returns true bila backup benar-benar keluar dari aplikasi.
 */
export async function backupNow(how: 'share' | 'download'): Promise<boolean> {
  try {
    const now = new Date();
    const text = JSON.stringify(await createBackup(now));
    const name = backupFilename(now);
    let result: ShareResult = 'failed';
    if (how === 'share' && canShareFiles()) result = await share(name, text);
    if (result === 'cancelled') {
      showToast('Backup belum dikirim');
      return false;
    }
    if (result === 'failed' && !(await downloadText(name, text, 'application/json'))) {
      showToast('Backup belum disimpan');
      return false;
    }
    await setSetting('lastBackupAt', now.getTime());
    showToast(
      result === 'shared'
        ? 'Backup dikirim'
        : isNative
          ? 'Backup disimpan'
          : 'Backup disimpan di folder Download',
    );
    return true;
  } catch (e) {
    showToast(errorMessage(e), 'error');
    return false;
  }
}
