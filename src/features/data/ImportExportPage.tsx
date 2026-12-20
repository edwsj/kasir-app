import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileDown, FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui';
import { loadCatalog, type Catalog } from '@/features/settings/menu/menuRepo';
import { dateStamp } from '@/lib/date';
import { acceptFiles } from '@/lib/download';
import { errorMessage } from '@/lib/errors';
import { useBackLayer } from '@/lib/useBackLayer';
import { ImportPreview } from './ImportPreview';
import {
  decodeCsv,
  exportMenuCsv,
  parseMenuCsv,
  templateMenuCsv,
  type ParsedMenu,
} from './menuCsv';
import { saveCsv } from './saveCsv';

export function ImportExportPage() {
  const catalog = useLiveQuery(loadCatalog);
  const [file, setFile] = useState<{ name: string; parsed: ParsedMenu } | null>(null);
  const close = () => setFile(null);
  useBackLayer(file !== null, close);

  if (file && catalog) {
    return (
      <ImportPreview fileName={file.name} parsed={file.parsed} catalog={catalog} onClose={close} />
    );
  }
  return <StartPage catalog={catalog} onFile={(name, parsed) => setFile({ name, parsed })} />;
}

interface StartPageProps {
  catalog: Catalog | undefined;
  onFile: (name: string, parsed: ParsedMenu) => void;
}

function StartPage({ catalog, onFile }: StartPageProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();

  const read = async (file: File | undefined) => {
    if (!file) return;
    setError(undefined);
    try {
      onFile(file.name, parseMenuCsv(decodeCsv(await file.arrayBuffer())));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const exportMenu = () => {
    if (!catalog) return;
    void saveCsv(
      `menu-${dateStamp()}.csv`,
      exportMenuCsv(catalog),
      `${catalog.menuItems.length} menu diekspor`,
    );
  };

  return (
    <Page
      title="Import & export menu"
      backTo="/lainnya"
      footer={
        <Button block size="lg" onClick={() => inputRef.current?.click()}>
          <FileUp className="size-6" aria-hidden />
          Pilih file CSV
        </Button>
      }
    >
      <div className="divide-y divide-line">
        <section className="space-y-3 px-4 py-5">
          <h2 className="text-lg font-bold">Export</h2>
          <p className="text-muted">
            Unduh menu saat ini, ubah harganya di Excel, lalu impor lagi di bawah.
          </p>
          <Button
            variant="secondary"
            block
            disabled={!catalog?.menuItems.length}
            onClick={exportMenu}
          >
            <Download className="size-5" aria-hidden />
            Export {catalog?.menuItems.length ?? 0} menu
          </Button>
          <Button
            variant="ghost"
            block
            onClick={() =>
              void saveCsv('template-menu.csv', templateMenuCsv(), 'Template disimpan')
            }
          >
            <FileDown className="size-5" aria-hidden />
            Unduh template
          </Button>
        </section>

        <section className="space-y-3 px-4 py-5">
          <h2 className="text-lg font-bold">Import</h2>
          <p className="text-muted">
            Pilih file CSV. Anda akan melihat semua perubahannya dulu; belum ada yang disimpan.
          </p>
          {error && (
            <p role="alert" className="font-medium text-danger">
              {error}
            </p>
          )}
        </section>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={acceptFiles(
          '.csv,.txt,text/csv,text/comma-separated-values,text/plain,application/csv,application/vnd.ms-excel',
        )}
        hidden
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = ''; // supaya file yang sama bisa dipilih lagi setelah diperbaiki
        }}
      />
    </Page>
  );
}
