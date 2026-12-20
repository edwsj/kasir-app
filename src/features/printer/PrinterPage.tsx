import { useLiveQuery } from 'dexie-react-hooks';
import { X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Page } from '@/components/layout/Page';
import { Button, Chip, ChoiceGroup, Input, showToast, Stepper, Switch } from '@/components/ui';
import { getSettings, setSetting, type SettingKey, type SettingsMap } from '@/db';
import { isNative } from '@/lib/platform';
import { normalizeUuid, PRINTER_SERVICES, sameChannel } from './ble';
import { NativeConnection } from './NativeConnection';
import {
  canPrint,
  choosePrinter,
  disconnectPrinter,
  forgetPrinter,
  reconnectPrinter,
  selectChannel,
  setExtraServices,
  usePrinterStore,
  type PrinterStatus,
} from './printerService';
import { printSample, printTest } from './printJobs';
import { PrintPreviewSheet } from './PrintPreviewSheet';
import { reportPrinterError } from './reportPrinterError';
import { sampleDoc, SAMPLES, type Sample } from './samples';

const run = (action: Promise<unknown>, done?: string) =>
  void action.then(() => done && showToast(done)).catch(reportPrinterError);

const set = <K extends SettingKey>(key: K, value: SettingsMap[K]) => run(setSetting(key, value));

export function PrinterPage() {
  const settings = useLiveQuery(getSettings);
  const hasPrinter = usePrinterStore((s) => canPrint(s.status));
  return (
    <Page
      title="Printer"
      backTo="/lainnya"
      footer={
        <Button size="lg" block disabled={!hasPrinter} onClick={printTest}>
          Tes cetak
        </Button>
      }
    >
      {settings && (
        <div className="divide-y divide-line">
          <ConnectionSection />
          <PaperSection settings={settings} />
          <KitchenSection settings={settings} />
          <SampleSection settings={settings} />
          <AdvancedSection settings={settings} />
        </div>
      )}
    </Page>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-4 px-4 py-5">
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const STATUS_TEXT: Record<PrinterStatus, string> = {
  unsupported: 'Tidak didukung di browser ini',
  none: 'Belum ada printer',
  disconnected: 'Terputus',
  connecting: 'Menyambungkan…',
  ready: 'Tersambung',
};

function ConnectionSection() {
  const { status, device } = usePrinterStore();
  return (
    <Section title="Koneksi">
      <div role="status">
        <p className="text-xl font-bold">{device?.name ?? STATUS_TEXT[status]}</p>
        {device && (
          <p className={status === 'ready' ? 'font-medium text-primary' : 'text-muted'}>
            {STATUS_TEXT[status]}
          </p>
        )}
      </div>
      {isNative ? <NativeConnection /> : <WebConnection />}
    </Section>
  );
}

/** PWA: printer dipilih dari jendela milik browser. */
function WebConnection() {
  const { status, device, lastError } = usePrinterStore();
  return (
    <>
      {(status === 'unsupported' || lastError) && <ConnectionHelp message={lastError?.message} />}

      {status !== 'unsupported' && (
        <div className="flex flex-wrap gap-3">
          {status === 'disconnected' && (
            <Button
              className="flex-1"
              onClick={() => run(reconnectPrinter(), 'Printer tersambung')}
            >
              Sambungkan
            </Button>
          )}
          {status === 'ready' && (
            <Button variant="secondary" onClick={() => run(disconnectPrinter())}>
              Putuskan
            </Button>
          )}
          <Button
            variant={device ? 'secondary' : 'primary'}
            className="flex-1"
            disabled={status === 'connecting'}
            onClick={() => run(choosePrinter(), 'Printer tersambung')}
          >
            {device ? 'Cari printer lain' : 'Cari printer'}
          </Button>
        </div>
      )}
    </>
  );
}

function ConnectionHelp({ message }: { message?: string }) {
  return (
    <div role="alert" className="space-y-2 rounded-xl border-2 border-danger p-4">
      {message && <p className="font-bold">{message}</p>}
      <p>
        Kalau printer sudah menyala tetapi tetap gagal, kemungkinan printer ini memakai{' '}
        <strong>Bluetooth Classic</strong>. Jenis itu tidak bisa dipakai dari browser; gunakan versi
        APK aplikasi ini.
      </p>
      <p className="text-sm text-muted">
        Untuk printer BLE, buka aplikasi lewat Chrome di Android dan pastikan Bluetooth serta izin
        &quot;Perangkat di sekitar&quot; aktif.
      </p>
    </div>
  );
}

function PaperSection({ settings }: { settings: SettingsMap }) {
  const step = (key: 'receiptCopies' | 'feedLines', min: number, max: number) => (delta: number) =>
    set(key, Math.min(max, Math.max(min, settings[key] + delta)));
  return (
    <Section title="Kertas & struk">
      <ChoiceGroup
        label="Ukuran kertas"
        value={settings.paperWidth}
        onChange={(v) => set('paperWidth', v)}
        options={[
          { value: 58, label: '58 mm' },
          { value: 80, label: '80 mm' },
        ]}
      />
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">Salinan struk lunas</span>
        <Stepper
          label="salinan struk"
          value={settings.receiptCopies}
          min={1}
          onStep={step('receiptCopies', 1, 5)}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">Baris kosong di akhir</span>
        <Stepper
          label="baris kosong"
          value={settings.feedLines}
          onStep={step('feedLines', 0, 10)}
        />
      </div>
      <Switch
        label="Cetak struk otomatis"
        description="Struk langsung tercetak begitu order lunas."
        checked={settings.autoPrintReceipt}
        onChange={(v) => set('autoPrintReceipt', v)}
      />
      <Switch
        label="Potong kertas otomatis"
        description="Hanya untuk printer yang punya pemotong."
        checked={settings.autoCut}
        onChange={(v) => set('autoCut', v)}
      />
    </Section>
  );
}

function KitchenSection({ settings }: { settings: SettingsMap }) {
  return (
    <Section title="Tiket dapur">
      <Switch
        label="Cetak dapur otomatis"
        description="Tercetak sendiri 4 detik setelah item terakhir ditambah."
        checked={settings.autoPrintKitchen}
        onChange={(v) => set('autoPrintKitchen', v)}
      />
      <Switch
        label="Pisahkan tiket Dapur dan Bar"
        description={
          settings.splitOrderTickets
            ? 'Tujuan tiap kategori diatur di halaman Kategori.'
            : 'Makanan dan minuman dicetak dalam satu tiket.'
        }
        checked={settings.splitOrderTickets}
        onChange={(v) => set('splitOrderTickets', v)}
      />
    </Section>
  );
}

function SampleSection({ settings }: { settings: SettingsMap }) {
  const [sample, setSample] = useState<Sample | null>(null);
  return (
    <Section title="Lihat contoh cetakan">
      <div className="flex flex-wrap gap-2">
        {SAMPLES.map((s) => (
          <Chip key={s.value} selected={false} onClick={() => setSample(s.value)}>
            {s.label}
          </Chip>
        ))}
      </div>
      {sample && (
        <PrintPreviewSheet
          onPrinterPage
          title={`Contoh: ${SAMPLES.find((s) => s.value === sample)?.label}`}
          load={() => Promise.resolve(sampleDoc(sample, settings))}
          onPrint={() => printSample(sample)}
          onClose={() => setSample(null)}
        />
      )}
    </Section>
  );
}

function AdvancedSection({ settings }: { settings: SettingsMap }) {
  const { channels, device } = usePrinterStore();
  if (isNative && !device) return null;
  return (
    <details className="px-4 py-5">
      <summary className="min-h-12 content-center text-lg font-bold">Pengaturan lanjutan</summary>
      <div className="space-y-4 pt-3">
        {channels.length > 1 && (
          <ChoiceGroup
            label="Jalur cetak (ganti bila hasil cetak kosong)"
            value={channels.findIndex((c) => sameChannel(c, device?.channel ?? null))}
            onChange={(i) => {
              const channel = channels[i];
              if (channel) run(selectChannel(channel), 'Jalur cetak diganti');
            }}
            options={channels.map((c, i) => ({
              value: i,
              label: c.characteristicUuid.slice(0, 8),
            }))}
          />
        )}
        {/* APK melihat semua layanan printer, jadi UUID-nya tidak perlu didaftarkan. */}
        {!isNative && <ExtraServices services={settings.printerServices} />}
        {device && (
          <Button
            variant="ghost"
            block
            className="text-danger!"
            onClick={() => run(forgetPrinter(), 'Printer dilupakan')}
          >
            Lupakan printer ini
          </Button>
        )}
      </div>
    </details>
  );
}

function ExtraServices({ services }: { services: string[] }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();

  const add = () => {
    const uuid = normalizeUuid(text);
    if (!uuid) setError('Isi 4 digit heksa (mis. FF00) atau UUID lengkap.');
    else if ([...PRINTER_SERVICES, ...services].includes(uuid)) setError('UUID ini sudah ada.');
    else {
      setText('');
      run(setExtraServices([...services, uuid]), 'Tersimpan. Cari printernya lagi.');
    }
  };

  return (
    <>
      <p className="text-muted">
        Printer BLE tidak dikenali? Tambahkan UUID layanannya dari buku manual, lalu cari printer
        lagi.
      </p>
      <ul className="space-y-2">
        {services.map((uuid) => (
          <li key={uuid} className="flex items-center justify-between rounded-xl bg-sunken pl-4">
            <span className="min-w-0 font-mono text-sm break-all">{uuid}</span>
            <button
              type="button"
              aria-label={`Hapus UUID ${uuid}`}
              onClick={() => run(setExtraServices(services.filter((s) => s !== uuid)))}
              className="grid size-12 shrink-0 place-items-center text-muted"
            >
              <X className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Input
          label="UUID layanan"
          placeholder="FF00"
          value={text}
          error={error}
          onChange={(e) => {
            setText(e.target.value);
            setError(undefined);
          }}
        />
        <Button type="submit" variant="secondary" block disabled={!text.trim()}>
          Tambah UUID
        </Button>
      </form>
    </>
  );
}
