import { showToast } from '@/components/ui';
import { downloadText } from '@/lib/download';
import { errorMessage } from '@/lib/errors';

/** @param done pesan bila file jadi disimpan */
export async function saveCsv(filename: string, csv: string, done: string) {
  try {
    if (await downloadText(filename, csv, 'text/csv;charset=utf-8')) showToast(done);
  } catch (e) {
    showToast(errorMessage(e), 'error');
  }
}
