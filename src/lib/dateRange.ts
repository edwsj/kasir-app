import { dateStamp } from './date';

export type RangeKey = 'today' | 'yesterday' | '7d' | 'month' | 'lastMonth' | 'custom';

/** Pilihan pengguna. `from`/`to` (YYYY-MM-DD, keduanya ikut) hanya dipakai untuk 'custom'. */
export interface RangeChoice {
  key: RangeKey;
  from: string;
  to: string;
}

/** Rentang waktu epoch ms; `end` tidak ikut. */
export interface DateRange {
  start: number;
  end: number;
}

export const RANGE_LABEL: Record<RangeKey, string> = {
  today: 'Hari ini',
  yesterday: 'Kemarin',
  '7d': '7 hari',
  month: 'Bulan ini',
  lastMonth: 'Bulan lalu',
  custom: 'Pilih tanggal',
};

export const TODAY: RangeChoice = { key: 'today', from: '', to: '' };

/** "2026-12-20" atau "20261220" → [2026, 11, 20] */
function parts(date: string): [number, number, number] {
  const d = date.replace(/-/g, '');
  return [Number(d.slice(0, 4)), Number(d.slice(4, 6)) - 1, Number(d.slice(6, 8))];
}

const at = (y: number, m: number, d: number) => new Date(y, m, d).getTime();

/** @param today YYYYMMDD menurut jam perangkat */
export function resolveRange(choice: RangeChoice, today: string): DateRange {
  const [y, m, d] = parts(today);
  switch (choice.key) {
    case 'today':
      return { start: at(y, m, d), end: at(y, m, d + 1) };
    case 'yesterday':
      return { start: at(y, m, d - 1), end: at(y, m, d) };
    case '7d':
      return { start: at(y, m, d - 6), end: at(y, m, d + 1) };
    case 'month':
      return { start: at(y, m, 1), end: at(y, m + 1, 1) };
    case 'lastMonth':
      return { start: at(y, m - 1, 1), end: at(y, m, 1) };
    case 'custom': {
      const [from, to] = [choice.from, choice.to].sort() as [string, string];
      const [ty, tm, td] = parts(to);
      return { start: at(...parts(from)), end: at(ty, tm, td + 1) };
    }
  }
}

export const inRange = (time: number, { start, end }: DateRange) => time >= start && time < end;

/** Awal setiap hari di dalam rentang. */
export function daysOf({ start, end }: DateRange): number[] {
  const days: number[] = [];
  for (const d = new Date(start); d.getTime() < end; d.setDate(d.getDate() + 1)) {
    days.push(d.getTime());
  }
  return days;
}

/** Untuk <input type="date">: "2026-12-20" */
export const isoDate = (time: number) =>
  dateStamp(new Date(time)).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');

const dmy = (time: number) => isoDate(time).split('-').reverse().join('/');

/** "20/12/2026" atau "14/12/2026 - 20/12/2026" */
export function describeRange({ start, end }: DateRange): string {
  const last = dmy(end - 1);
  return dmy(start) === last ? last : `${dmy(start)} - ${last}`;
}
