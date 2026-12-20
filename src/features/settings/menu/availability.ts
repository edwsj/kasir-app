import type { MenuItem } from '@/db';

export type Availability = 'available' | 'soldout' | 'inactive';

/**
 * Status menu pada tanggal `today` ("YYYYMMDD").
 * - soldout: habis hari itu saja. Yang disimpan tanggalnya, jadi besok pulih sendiri tanpa proses
 *   apa pun, termasuk bila aplikasi tidak dibuka semalaman.
 * - inactive: tidak dijual lagi sampai diaktifkan manual.
 */
export function availabilityOf(
  item: Pick<MenuItem, 'active' | 'soldOutDate'>,
  today: string,
): Availability {
  if (!item.active) return 'inactive';
  return item.soldOutDate === today ? 'soldout' : 'available';
}
