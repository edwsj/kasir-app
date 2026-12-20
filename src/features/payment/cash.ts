/** Pembulatan ke atas ke pecahan yang biasa dikeluarkan pelanggan. */
const STEPS = [5_000, 10_000, 50_000, 100_000];
const FIXED = [50_000, 100_000];

/**
 * Saran uang yang diterima, selain uang pas: 87.000 → 90.000, 100.000, 150.000. Selalu lebih besar
 * dari total, urut, dan tanpa duplikat.
 */
export function suggestCash(total: number): number[] {
  const up = (step: number) => Math.ceil(total / step) * step;
  const steps = total < 20_000 ? [...STEPS, 20_000] : STEPS;
  const options = [...steps.map(up), up(50_000) + 50_000, ...FIXED];
  return [...new Set(options)].filter((v) => v > total).sort((a, b) => a - b);
}
