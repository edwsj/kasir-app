import { showToast } from '@/components/ui';

const KEY = 'pesan-setelah-mulai-ulang';

/**
 * Mulai ulang di halaman Meja setelah seluruh isi database berganti, supaya tidak ada state lama
 * (filter, antrean cetak, printer) yang tertinggal.
 */
export function restartApp(message: string) {
  sessionStorage.setItem(KEY, message);
  window.location.replace('#/meja');
  window.location.reload();
}

/** Dipanggil sekali saat aplikasi mulai. */
export function showRestartMessage() {
  const message = sessionStorage.getItem(KEY);
  if (!message) return;
  sessionStorage.removeItem(KEY);
  showToast(message);
}
