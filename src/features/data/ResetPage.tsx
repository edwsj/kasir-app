import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Page } from '@/components/layout/Page';
import { Button, Input, showToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { restartApp } from '@/lib/restart';
import { countData, resetData, type ResetMode } from './backup';
import { BackupButtons } from './BackupButtons';

const CONFIRM_WORD = 'RESET';

const MODES: { value: ResetMode; title: string; description: string; done: string }[] = [
  {
    value: 'transactions',
    title: 'Transaksi saja',
    description: 'Menu, meja, dan pengaturan tetap ada.',
    done: 'Transaksi dihapus',
  },
  {
    value: 'menu',
    title: 'Menu dan kategori',
    description: 'Transaksi, meja, dan pengaturan tetap ada.',
    done: 'Menu dan kategori dihapus',
  },
  {
    value: 'all',
    title: 'Semua data',
    description: 'Aplikasi kembali kosong, tanpa menu, meja, dan transaksi.',
    done: 'Semua data dihapus',
  },
];

export function ResetPage() {
  const counts = useLiveQuery(countData);
  const [mode, setMode] = useState<ResetMode | null>(null);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const chosen = MODES.find((m) => m.value === mode);

  const reset = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      await resetData(chosen.value);
      restartApp(chosen.done);
    } catch (e) {
      showToast(errorMessage(e), 'error');
      setBusy(false);
    }
  };

  return (
    <Page
      title="Reset data"
      backTo="/lainnya/data"
      footer={
        <Button
          variant="danger"
          size="lg"
          block
          disabled={!chosen || busy || word.trim().toUpperCase() !== CONFIRM_WORD}
          onClick={() => void reset()}
        >
          {chosen ? `Hapus ${chosen.title.toLowerCase()}` : 'Hapus'}
        </Button>
      }
    >
      <div className="divide-y divide-line">
        <section className="space-y-3 px-4 py-5">
          <h2 className="text-lg font-bold">1. Backup dulu</h2>
          <p className="text-muted">Data yang dihapus hanya bisa kembali dari file backup.</p>
          <BackupButtons variant="secondary" />
        </section>

        <section className="px-4 py-5">
          <h2 className="text-lg font-bold">2. Pilih yang dihapus</h2>
          {counts && (
            <p className="text-muted">
              Sekarang ada {formatNumber(counts.menus)} menu dan {formatNumber(counts.orders)}{' '}
              transaksi
              {counts.openOrders > 0 && `, ${counts.openOrders} belum dibayar`}.
            </p>
          )}
          <div role="radiogroup" aria-label="Yang dihapus" className="mt-3 space-y-2">
            {MODES.map((m) => (
              <label
                key={m.value}
                className={cn(
                  'flex min-h-16 items-center gap-3 rounded-xl border bg-surface px-4 py-2',
                  mode === m.value ? 'border-danger' : 'border-line',
                )}
              >
                <input
                  type="radio"
                  name="reset"
                  checked={mode === m.value}
                  onChange={() => setMode(m.value)}
                  className="size-5 shrink-0 accent-danger"
                />
                <span>
                  <span className="block font-semibold">{m.title}</span>
                  <span className="block text-sm text-muted">{m.description}</span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className="px-4 py-5">
          <h2 className="mb-3 text-lg font-bold">3. Konfirmasi</h2>
          <Input
            label={`Ketik ${CONFIRM_WORD}`}
            autoCapitalize="characters"
            autoCorrect="off"
            value={word}
            onChange={(e) => setWord(e.target.value)}
          />
        </section>
      </div>
    </Page>
  );
}
