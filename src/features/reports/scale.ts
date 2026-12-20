const decimal = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Untuk sumbu grafik: 250000 → "250 rb", 1500000 → "1,5 jt" */
export function compactRupiah(amount: number): string {
  if (amount >= 1_000_000) return `${decimal(amount / 1_000_000)} jt`;
  if (amount >= 1_000) return `${decimal(amount / 1_000)} rb`;
  return String(amount);
}

/** Batas atas sumbu: angka bulat terkecil (1, 2, 3, 4, 5, 6, 8 × 10ⁿ) yang memuat nilai tertinggi. */
export function niceMax(value: number): number {
  if (value <= 0) return 1_000;
  const unit = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 3, 4, 5, 6, 8].find((n) => n * unit >= value) ?? 10) * unit;
}
