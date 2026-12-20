/** Simpan teks sebagai file unduhan. Di APK (fase akhir) perlu diganti plugin Filesystem. */
export function downloadText(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Beri waktu Chrome Android mulai mengunduh sebelum URL dilepas.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
