import { setSetting } from '@/db';
import { showToast } from '@/components/ui';
import { downloadText } from '@/lib/download';
import { errorMessage } from '@/lib/errors';
import { backupFilename, createBackup } from './backup';

/**
 * Chrome menolak membagikan file .json, jadi yang dibagikan berakhiran .json.txt dengan isi yang
 * sama. Restore menerima keduanya.
 */
const shareable = (name: string, text: string) =>
  new File([text], `${name}.txt`, { type: 'text/plain' });

export const canShareFiles = () =>
  typeof navigator.share === 'function' &&
  typeof navigator.canShare === 'function' &&
  navigator.canShare({ files: [shareable('tes.json', '{}')] });

async function share(file: File): Promise<'shared' | 'cancelled' | 'failed'> {
  try {
    await navigator.share({ files: [file], title: file.name });
    return 'shared';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    // Mis. izin ketukan sudah kedaluwarsa karena datanya banyak.
    console.warn('Gagal membagikan backup', e);
    return 'failed';
  }
}

/**
 * Buat backup lalu bagikan; bila tidak bisa, unduh.
 * @returns true bila backup benar-benar keluar dari aplikasi.
 */
export async function backupNow(how: 'share' | 'download'): Promise<boolean> {
  try {
    const now = new Date();
    const text = JSON.stringify(await createBackup(now));
    const name = backupFilename(now);
    const result =
      how === 'share' && canShareFiles() ? await share(shareable(name, text)) : 'failed';
    if (result === 'cancelled') {
      showToast('Backup belum dikirim');
      return false;
    }
    if (result === 'failed') downloadText(name, text, 'application/json');
    await setSetting('lastBackupAt', now.getTime());
    showToast(result === 'failed' ? 'Backup disimpan di folder Download' : 'Backup dikirim');
    return true;
  } catch (e) {
    showToast(errorMessage(e), 'error');
    return false;
  }
}
