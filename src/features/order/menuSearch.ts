const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const wordsOf = (text: string) =>
  normalize(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Nilai kecocokan (makin kecil makin cocok), atau null bila tidak cocok. Yang dicocokkan:
 * kode menu, awal kata ("gor spe" → Nasi Goreng Spesial), dan inisial ("ngs").
 */
export function matchMenu(query: string, name: string, code: string): number | null {
  const tokens = wordsOf(query);
  if (tokens.length === 0) return 0;
  const words = wordsOf(name);
  const joined = tokens.join('');
  const codeText = wordsOf(code).join('');
  const initials = words.map((w) => w[0]).join('');

  if (codeText && codeText === joined) return 0;
  if (words.join(' ').startsWith(tokens.join(' '))) return 1;
  if (joined.length > 1 && initials.startsWith(joined)) return 2;
  if (tokens.every((t) => words.some((w) => w.startsWith(t)))) return 3;
  if (joined.length > 1 && initials.includes(joined)) return 4;
  if (codeText.startsWith(joined)) return 5;
  return null;
}

/** Saring dan urutkan; menu dengan nilai sama tetap pada urutan semula. */
export function searchMenu<T extends { name: string; code: string }>(items: T[], query: string) {
  return items
    .map((item) => ({ item, score: matchMenu(query, item.name, item.code) }))
    .filter((r): r is { item: T; score: number } => r.score !== null)
    .sort((a, b) => a.score - b.score)
    .map((r) => r.item);
}
