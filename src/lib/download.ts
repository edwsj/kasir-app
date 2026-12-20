import { saveNativeFile } from './nativeFiles';
import { isNative } from './platform';

/**
 * Simpan teks sebagai file: unduhan di browser, pemilih lokasi di APK.
 * @returns false bila pengguna membatalkan
 */
export async function downloadText(filename: string, text: string, type: string) {
  if (isNative) return saveNativeFile(filename, text, type);
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Beri waktu Chrome Android mulai mengunduh sebelum URL dilepas.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/**
 * Nilai `accept` untuk input file. Pemilih file di APK menyembunyikan file yang jenisnya tidak
 * dikenali, mis. backup kiriman WhatsApp; isinya tetap diperiksa setelah dipilih.
 */
export const acceptFiles = (types: string) => (isNative ? '*/*' : types);
