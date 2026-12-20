import { showToast } from '@/components/ui';
import { errorMessage } from '@/lib/errors';
import { PrinterError } from './adapter';

/** Menutup jendela pilihan printer bukan kesalahan, jadi tidak diberi pesan. */
export function reportPrinterError(e: unknown) {
  if (e instanceof PrinterError && e.code === 'cancelled') return;
  showToast(errorMessage(e), 'error');
}
