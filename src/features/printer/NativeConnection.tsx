import { Bluetooth, Check, RefreshCw, Search, Settings } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, showToast } from '@/components/ui';
import type { PrinterDevice } from '@/db';
import { cn } from '@/lib/cn';
import { BluetoothClassic, type BluetoothState } from './bluetoothClassic';
import { listPaired, nativeError, scanBle } from './nativeBluetooth';
import { connectTo, disconnectPrinter, reconnectPrinter, usePrinterStore } from './printerService';
import { reportPrinterError } from './reportPrinterError';

const SCAN_MILLIS = 15_000;

const report = (e: unknown) => reportPrinterError(nativeError(e));

const connect = (action: Promise<void>) =>
  void action.then(() => showToast('Printer tersambung')).catch(report);

/** Bluetooth bisa berubah di luar aplikasi, jadi dibaca ulang setiap kembali tampil. */
function useBluetooth() {
  const [state, setState] = useState<BluetoothState | null>(null);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        BluetoothClassic.getState().then(setState).catch(report);
      }
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
  return {
    state,
    update: (next: Promise<BluetoothState>) => void next.then(setState).catch(report),
  };
}

/** APK: printer dipilih dari daftar di halaman ini. */
export function NativeConnection() {
  const status = usePrinterStore((s) => s.status);
  const { state, update } = useBluetooth();

  if (!state) return null;
  if (!state.supported) return <p>HP ini tidak punya Bluetooth, jadi tidak bisa mencetak.</p>;
  if (state.permission !== 'granted') {
    const blocked = state.permission === 'denied';
    return (
      <Notice
        title="Izin Bluetooth diperlukan"
        action={blocked ? 'Buka pengaturan aplikasi' : 'Izinkan Bluetooth'}
        onAction={() =>
          blocked
            ? void BluetoothClassic.openAppSettings().catch(report)
            : update(BluetoothClassic.requestPermission())
        }
      >
        {blocked
          ? 'Izinnya pernah ditolak. Buka Izin → Perangkat di sekitar → Izinkan, lalu kembali ke sini.'
          : 'Android akan menanyakan akses ke "perangkat di sekitar". Izin itu hanya dipakai untuk menemukan dan menyambungkan printer.'}
      </Notice>
    );
  }
  if (!state.enabled) {
    return (
      <Notice
        title="Bluetooth HP sedang mati"
        action="Nyalakan Bluetooth"
        onAction={() => update(BluetoothClassic.enable())}
      />
    );
  }

  return (
    <>
      {status === 'disconnected' && (
        <Button block onClick={() => connect(reconnectPrinter())}>
          Sambungkan
        </Button>
      )}
      {status === 'ready' && (
        <Button block variant="secondary" onClick={() => void disconnectPrinter().catch(report)}>
          Putuskan
        </Button>
      )}
      <PrinterPicker scanNeedsLocation={state.scanNeedsLocation} />
    </>
  );
}

const TABS = [
  { value: 'classic', label: 'Classic', hint: '(sudah di-pair)' },
  { value: 'ble', label: 'BLE', hint: '(scan)' },
] as const;

function PrinterPicker({ scanNeedsLocation }: { scanNeedsLocation: boolean }) {
  const [tab, setTab] = useState(() => usePrinterStore.getState().device?.transport ?? 'classic');
  return (
    <div>
      <div role="tablist" aria-label="Jenis printer" className="flex rounded-xl bg-sunken p-1">
        {TABS.map(({ value, label, hint }) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`tab-${value}`}
            aria-controls="daftar-printer"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              'min-h-12 flex-1 rounded-lg px-2 text-base font-medium',
              tab === value ? 'bg-surface text-ink shadow-sm' : 'text-muted',
            )}
          >
            {label} <span className="block text-sm font-normal">{hint}</span>
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id="daftar-printer"
        aria-labelledby={`tab-${tab}`}
        className="space-y-3 pt-4"
      >
        {tab === 'classic' ? <ClassicList /> : <BleList needsLocation={scanNeedsLocation} />}
      </div>
    </div>
  );
}

function ClassicList() {
  const [devices, setDevices] = useState<PrinterDevice[] | null>(null);
  const refresh = useCallback(() => {
    if (document.visibilityState === 'visible') listPaired().then(setDevices).catch(report);
  }, []);
  useEffect(() => {
    refresh();
    document.addEventListener('visibilitychange', refresh); // kembali dari pengaturan Bluetooth
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [refresh]);

  return (
    <>
      <p className="text-muted">
        Sebagian besar printer 58 mm memakai jenis ini. Printer baru harus dipasangkan dulu di
        pengaturan Bluetooth HP; PIN-nya biasanya 0000 atau 1234.
      </p>
      {devices?.length === 0 && (
        <p className="font-medium">Belum ada perangkat yang dipasangkan.</p>
      )}
      <DeviceList devices={devices ?? []} />
      <Button
        block
        variant="secondary"
        onClick={() => void BluetoothClassic.openBluetoothSettings().catch(report)}
      >
        <Settings className="size-5" aria-hidden />
        Pasangkan printer baru
      </Button>
    </>
  );
}

function BleList({ needsLocation }: { needsLocation: boolean }) {
  const [devices, setDevices] = useState<PrinterDevice[]>([]);
  const [phase, setPhase] = useState<'idle' | 'scanning' | 'done'>('idle');
  const stopRef = useRef<(() => void) | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopRef.current?.();
    };
  }, []);

  const scan = async () => {
    setDevices([]);
    setPhase('scanning');
    try {
      const stopScan = await scanBle(needsLocation, (found) =>
        setDevices((all) => (all.some((d) => d.id === found.id) ? all : [...all, found])),
      );
      const timer = setTimeout(() => stopRef.current?.(), SCAN_MILLIS);
      stopRef.current = () => {
        stopRef.current = null;
        clearTimeout(timer);
        void stopScan();
        setPhase('done');
      };
      if (!mounted.current) stopRef.current(); // halaman ditutup selagi menunggu izin
    } catch (e) {
      setPhase('idle');
      report(e);
    }
  };

  return (
    <>
      <p className="text-muted">
        Untuk printer yang tidak muncul di daftar Classic. Nyalakan printer dan dekatkan ke HP.
        {needsLocation &&
          ' Android versi ini mewajibkan izin lokasi untuk mencari; lokasi Anda tidak disimpan.'}
      </p>
      <DeviceList devices={devices} onPick={() => stopRef.current?.()} />
      {phase === 'done' && devices.length === 0 && (
        <p className="font-medium">Tidak ada printer BLE di sekitar.</p>
      )}
      <Button block variant="secondary" disabled={phase === 'scanning'} onClick={() => void scan()}>
        {phase === 'done' ? (
          <RefreshCw className="size-5" aria-hidden />
        ) : (
          <Search className="size-5" aria-hidden />
        )}
        {phase === 'scanning' ? 'Mencari…' : phase === 'done' ? 'Cari lagi' : 'Cari printer'}
      </Button>
    </>
  );
}

function DeviceList({ devices, onPick }: { devices: PrinterDevice[]; onPick?: () => void }) {
  const { status, device: current } = usePrinterStore();
  const [target, setTarget] = useState<string>();
  if (devices.length === 0) return null;

  const pick = (device: PrinterDevice) => {
    onPick?.();
    setTarget(device.id);
    connect(connectTo(device));
  };

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
      {devices.map((device) => {
        const isCurrent =
          status === 'ready' && current?.id === device.id && current.transport === device.transport;
        return (
          <li key={device.id}>
            <button
              type="button"
              disabled={isCurrent}
              onClick={() => pick(device)}
              className="flex min-h-16 w-full items-center gap-3 bg-surface px-4 py-2 text-left"
            >
              <Bluetooth className="size-5 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{device.name}</span>
                <span className="block text-sm text-muted">{device.id}</span>
              </span>
              {isCurrent && (
                <Check className="size-6 shrink-0 text-primary" aria-label="Tersambung" />
              )}
              {status === 'connecting' && target === device.id && (
                <span className="shrink-0 text-sm font-medium text-primary">Menyambungkan…</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

interface NoticeProps {
  title: string;
  children?: ReactNode;
  action: string;
  onAction: () => void;
}

function Notice({ title, children, action, onAction }: NoticeProps) {
  return (
    <div className="space-y-3 rounded-xl border-2 border-primary p-4">
      <p className="font-bold">{title}</p>
      {children && <p>{children}</p>}
      <Button block onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}
