import { FileUp, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui';
import { acceptFiles } from '@/lib/download';
import { errorMessage } from '@/lib/errors';
import { useBackLayer } from '@/lib/useBackLayer';
import { prepareRestore, type PreparedRestore } from './backup';
import { BackupButtons } from './BackupButtons';
import { RestorePreview } from './RestorePreview';

export function BackupPage() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [prepared, setPrepared] = useState<PreparedRestore | null>(null);
  const close = () => setPrepared(null);
  useBackLayer(prepared !== null, close);

  const read = async (file: File | undefined) => {
    if (!file) return;
    setError(undefined);
    try {
      setPrepared(await prepareRestore(await file.text()));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (prepared) return <RestorePreview prepared={prepared} onClose={close} />;

  return (
    <Page title="Cadangan data" backTo="/lainnya">
      <div className="divide-y divide-line">
        <section className="space-y-3 px-4 py-5">
          <h2 className="text-lg font-bold">Backup</h2>
          <p className="text-muted">
            Semua data hanya ada di HP ini. Simpan salinannya di tempat lain, supaya tidak hilang
            bila HP rusak atau hilang.
          </p>
          <BackupButtons />
          <p className="text-sm text-muted">
            File berisi seluruh transaksi dan nama pelanggan. Kirim hanya ke tempat Anda sendiri.
          </p>
        </section>

        <section className="space-y-3 px-4 py-5">
          <h2 className="text-lg font-bold">Pulihkan</h2>
          <p className="text-muted">
            Pilih file backup. Isinya ditampilkan dulu; belum ada yang diganti.
          </p>
          <Button variant="secondary" block onClick={() => inputRef.current?.click()}>
            <FileUp className="size-5" aria-hidden />
            Pilih file backup
          </Button>
          {error && (
            <p role="alert" className="font-medium text-danger">
              {error}
            </p>
          )}
        </section>

        <section className="space-y-3 px-4 py-5">
          <h2 className="text-lg font-bold">Hapus data</h2>
          <p className="text-muted">Untuk mulai dari awal, misalnya setelah masa percobaan.</p>
          <Button
            variant="secondary"
            block
            className="text-danger!"
            onClick={() => navigate('/lainnya/reset')}
          >
            <Trash2 className="size-5" aria-hidden />
            Reset data
          </Button>
        </section>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={acceptFiles('.json,.txt,application/json,text/plain')}
        hidden
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </Page>
  );
}
