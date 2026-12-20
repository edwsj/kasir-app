import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Share2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { getSettings } from '@/db';
import { formatDateTime } from '@/lib/date';
import { backupNow, canShareFiles } from './backupFile';

/** "Backup terakhir" beserta tombol kirim dan simpan. */
export function BackupButtons({ variant = 'primary' }: { variant?: 'primary' | 'secondary' }) {
  const last = useLiveQuery(async () => (await getSettings()).lastBackupAt);
  const [busy, setBusy] = useState(false);
  const [shares] = useState(canShareFiles);

  const run = async (how: 'share' | 'download') => {
    setBusy(true);
    await backupNow(how);
    setBusy(false);
  };

  return (
    <div className="space-y-3">
      <p>
        Backup terakhir:{' '}
        <span className="font-semibold">
          {last === undefined ? '' : last === null ? 'belum pernah' : formatDateTime(last)}
        </span>
      </p>
      {shares && (
        <Button block variant={variant} disabled={busy} onClick={() => void run('share')}>
          <Share2 className="size-5" aria-hidden />
          Kirim ke WhatsApp atau Drive
        </Button>
      )}
      <Button
        block
        variant={shares ? 'secondary' : variant}
        disabled={busy}
        onClick={() => void run('download')}
      >
        <Download className="size-5" aria-hidden />
        Simpan di HP ini
      </Button>
    </div>
  );
}
