import type { PrintTarget } from '@/db';

export const CATEGORY_COLORS = [
  { value: '#b45309', name: 'Cokelat' },
  { value: '#0369a1', name: 'Biru' },
  { value: '#7e22ce', name: 'Ungu' },
  { value: '#15803d', name: 'Hijau' },
  { value: '#be123c', name: 'Merah' },
  { value: '#a16207', name: 'Kuning tua' },
  { value: '#0e7490', name: 'Toska' },
  { value: '#475569', name: 'Abu-abu' },
];

export const PRINT_TARGETS: { value: PrintTarget; label: string }[] = [
  { value: 'kitchen', label: 'Dapur' },
  { value: 'bar', label: 'Bar' },
  { value: 'none', label: 'Tidak dicetak' },
];

/** Keterangan cetak di daftar kategori; tanpa pemisahan tiket, Dapur/Bar tidak relevan. */
export function printTargetLabel(target: PrintTarget, split: boolean): string {
  if (!split) return target === 'none' ? 'tidak dicetak' : '';
  return `cetak: ${PRINT_TARGETS.find((t) => t.value === target)?.label}`;
}

export const colorForIndex = (index: number) =>
  CATEGORY_COLORS[index % CATEGORY_COLORS.length]?.value ?? '#475569';

/** Tebakan awal untuk kategori yang dibuat lewat import; bisa diubah di halaman Kategori. */
export const guessPrintTarget = (categoryName: string): PrintTarget =>
  /\b(minum\w*|kopi|teh|jus|juice|drinks?|beverages?|bar)\b/i.test(categoryName)
    ? 'bar'
    : 'kitchen';
