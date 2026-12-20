/** "Makanan" → "MKN": huruf pertama, lalu konsonan, dilengkapi huruf vokal bila kurang. */
export function codePrefix(categoryName: string): string {
  const letters = categoryName.toUpperCase().replace(/[^A-Z]/g, '');
  const rest = letters.slice(1);
  const ordered =
    letters.slice(0, 1) + rest.replace(/[AIUEO]/g, '') + rest.replace(/[^AIUEO]/g, '');
  return ordered.slice(0, 3).padEnd(3, 'X');
}

/** Kode berikutnya yang belum dipakai. `usedCodes` berisi kode huruf besar. */
export function nextCode(categoryName: string, usedCodes: ReadonlySet<string>): string {
  const prefix = codePrefix(categoryName);
  let max = 0;
  for (const code of usedCodes) {
    if (!code.startsWith(prefix)) continue;
    const digits = code.slice(prefix.length);
    if (/^\d{1,6}$/.test(digits)) max = Math.max(max, Number(digits));
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

export const codeKey = (code: string) => code.trim().toUpperCase();
