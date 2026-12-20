import { useEffect, useState } from 'react';

/** Date → "20261220" menurut jam perangkat. */
export const dateStamp = (d = new Date()) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

/** Tanggal hari ini; komponen ikut diperbarui saat hari berganti walau aplikasi dibiarkan terbuka. */
export function useToday(): string {
  const [today, setToday] = useState(() => dateStamp());
  useEffect(() => {
    const check = () => setToday(dateStamp());
    const timer = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return today;
}

const two = (n: number) => String(n).padStart(2, '0');

/** Epoch ms → "20/12/2026 16:05" menurut jam perangkat. */
export function formatDateTime(at: number): string {
  const d = new Date(at);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
