import { create } from 'zustand';
import { showToast } from '@/components/ui';
import { getSettings, setSetting, type PrinterChannel, type PrinterDevice } from '@/db';
import { isNative } from '@/lib/platform';
import { PrinterError, type ManagedPrinterAdapter, type PrinterErrorCode } from './adapter';
import { NativeBluetoothAdapter } from './nativeBluetooth';
import { createPrintQueue, type PrintJob, type QueueState } from './printQueue';
import { WebBluetoothAdapter } from './webBluetooth';

export type PrinterStatus =
  | 'unsupported'
  /** Belum pernah memilih printer. */
  | 'none'
  | 'disconnected'
  | 'connecting'
  | 'ready';

interface PrinterState {
  status: PrinterStatus;
  device: PrinterDevice | null;
  channels: PrinterChannel[];
  lastError: { code: PrinterErrorCode; message: string } | null;
  queue: QueueState;
}

export const usePrinterStore = create<PrinterState>(() => ({
  status: isNative || WebBluetoothAdapter.isSupported() ? 'none' : 'unsupported',
  device: null,
  channels: [],
  lastError: null,
  queue: { waiting: [], printing: false, error: null },
}));

const set = usePrinterStore.setState;

/** Ada printer yang bisa dituju, walau mungkin perlu disambungkan lagi. */
export const canPrint = (status: PrinterStatus) => status !== 'unsupported' && status !== 'none';

const RECONNECT_DELAYS = [1_000, 4_000, 15_000];

function onDisconnect() {
  set({ status: 'disconnected', channels: [] });
  void reconnectQuietly();
}

// Web Bluetooth tidak ada di WebView, dan Bluetooth Classic tidak ada di browser.
const native = isNative ? new NativeBluetoothAdapter(onDisconnect) : null;
const web = new WebBluetoothAdapter(onDisconnect);
const adapter: ManagedPrinterAdapter = native ?? web;

let connecting: Promise<void> | null = null;

/** Sambungkan ke printer yang sudah dikenal. Panggilan bersamaan memakai percobaan yang sama. */
function connect(): Promise<void> {
  if (adapter.isConnected()) return Promise.resolve();
  connecting ??= (async () => {
    set({ status: 'connecting' });
    try {
      await adapter.connect();
      const device = adapter.current;
      if (device) {
        adapter.config.saved = device;
        await setSetting('printerDevice', device);
      }
      manuallyDisconnected = false;
      set({ status: 'ready', device, channels: adapter.channels, lastError: null });
    } catch (e) {
      set((s) => ({
        status: s.device ? 'disconnected' : 'none',
        lastError: e instanceof PrinterError ? { code: e.code, message: e.message } : null,
      }));
      throw e;
    }
  })().finally(() => {
    connecting = null;
  });
  return connecting;
}

let reconnecting = false;
/** Pengguna memutus printer sendiri; jangan disambungkan lagi sampai diminta atau mencetak. */
let manuallyDisconnected = false;

/** Printer sering tidur atau keluar jangkauan; coba beberapa kali tanpa mengganggu kasir. */
async function reconnectQuietly() {
  if (reconnecting) return;
  reconnecting = true;
  for (const delay of RECONNECT_DELAYS) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (usePrinterStore.getState().status !== 'disconnected') break;
    try {
      await connect();
      break;
    } catch {
      // dicoba lagi
    }
  }
  reconnecting = false;
}

const queue = createPrintQueue({
  send: async (bytes) => {
    await connect();
    await adapter.write(bytes);
  },
  onChange: (state) => set({ queue: state }),
  onPrinted: (label) => showToast(`${label} tercetak`),
});

export const addPrintJob = (job: PrintJob) => void queue.add(job);
export const clearPrintQueue = () => queue.clear();

/** Dipanggil sekali saat aplikasi mulai. */
export async function initPrinter() {
  if (usePrinterStore.getState().status === 'unsupported') return;
  const { printerDevice, printerServices } = await getSettings();
  adapter.config = { saved: printerDevice, extraServices: printerServices };
  // Di APK, printer yang dipilih dari browser harus dipilih ulang.
  if (!printerDevice || (native && !printerDevice.transport)) return;
  set({ status: 'disconnected', device: printerDevice });

  const tryConnect = async () => {
    if (document.visibilityState !== 'visible') return;
    if (manuallyDisconnected || usePrinterStore.getState().status !== 'disconnected') return;
    if (await adapter.restore()) await connect().catch(() => {});
  };
  document.addEventListener('visibilitychange', () => void tryConnect());
  await tryConnect();
}

/** PWA: pilih printer dari jendela browser, lalu sambungkan. Panggil langsung dari ketukan. */
export async function choosePrinter(name?: string) {
  if (native) throw new PrinterError('needs_choice', 'Pilih printer di Lainnya → Printer.');
  try {
    await web.choose(name);
  } catch (e) {
    if (e instanceof PrinterError && e.code !== 'cancelled') {
      set({ lastError: { code: e.code, message: e.message } });
    }
    throw e;
  }
  await connect();
}

/** APK: sambungkan ke printer dari daftar. Bila gagal, printer sebelumnya tetap yang dipakai. */
export async function connectTo(device: PrinterDevice) {
  if (!native) return;
  await native.disconnect();
  await connecting?.catch(() => {});
  native.pick(device);
  try {
    await connect();
  } catch (e) {
    native.pick(null);
    throw e;
  }
}

/**
 * Sambungkan lagi ke printer terakhir. Setelah aplikasi dibuka ulang, sebagian browser lupa izinnya;
 * jendela pilihan lalu muncul dan hanya berisi printer itu.
 */
export async function reconnectPrinter() {
  if (await adapter.restore()) return connect();
  return choosePrinter(usePrinterStore.getState().device?.name);
}

export async function retryPrinting() {
  await reconnectPrinter();
  await queue.retry();
}

export async function forgetPrinter() {
  await adapter.disconnect();
  adapter.forget();
  adapter.config.saved = null;
  await setSetting('printerDevice', null);
  set({ status: 'none', device: null, channels: [], lastError: null });
}

export async function disconnectPrinter() {
  manuallyDisconnected = true;
  await adapter.disconnect();
  set({ status: 'disconnected', channels: [] });
}

/** Pakai jalur tulis lain pada printer yang sedang tersambung. */
export async function selectChannel(channel: PrinterChannel) {
  const { device } = usePrinterStore.getState();
  if (!device) return;
  adapter.config.saved = { ...device, channel };
  await adapter.disconnect();
  await connect();
}

export async function setExtraServices(services: string[]) {
  adapter.config.extraServices = services;
  await setSetting('printerServices', services);
}
