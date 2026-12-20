/** 25000 → "25.000". Ditulis manual agar hasilnya sama di semua perangkat (tanpa Intl). */
export function formatNumber(amount: number): string {
  const digits = String(Math.abs(Math.trunc(amount))).replace(/\B(?=(\d{3})+$)/g, '.');
  return `${amount < 0 ? '-' : ''}${digits}`;
}

/** 25000 → "Rp 25.000". */
export function formatRupiah(amount: number): string {
  return `${amount < 0 ? '-' : ''}Rp ${formatNumber(Math.abs(amount))}`;
}
