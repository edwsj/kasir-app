import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { create } from 'zustand';
import { db, getSettings } from '@/db';
import { useToday } from '@/lib/date';
import { useNow } from '@/lib/useNow';
import { backupOverdue } from './backup';

/** Tanggal pengingat ditutup; besok muncul lagi. */
const useDismissed = create<{ on: string | null }>(() => ({ on: null }));

/** Di atas navigasi bawah, hanya di halaman tab: tidak mengganggu saat mencatat pesanan. */
export function BackupReminder() {
  const now = useNow();
  const today = useToday();
  const dismissedOn = useDismissed((s) => s.on);
  const data = useLiveQuery(async () => ({
    last: (await getSettings()).lastBackupAt,
    first: (await db.orders.orderBy('createdAt').first())?.createdAt,
  }));
  const days = data ? backupOverdue(data.last, data.first, now) : null;
  if (days === null || dismissedOn === today) return null;

  return (
    <div
      role="status"
      className="flex shrink-0 items-center bg-billed pl-4 font-medium text-on-billed"
    >
      <p className="min-w-0 flex-1 py-2">
        {data?.last ? `Sudah ${days} hari tanpa backup` : 'Data belum pernah di-backup'}
      </p>
      <button
        type="button"
        onClick={() => useDismissed.setState({ on: today })}
        className="min-h-12 px-3"
      >
        Nanti
      </button>
      <Link
        to="/lainnya/data"
        className="flex min-h-12 items-center pr-4 pl-3 font-bold underline underline-offset-4"
      >
        Backup
      </Link>
    </div>
  );
}
