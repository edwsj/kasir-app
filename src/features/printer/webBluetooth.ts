import type { PrinterChannel, PrinterDevice } from '@/db';
import { PrinterError, type PrinterAdapter } from './adapter';

/** Layanan BLE yang umum dipakai printer thermal. */
export const PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
];

/** Jalur tulis yang dikenal, didahulukan bila printer membuka beberapa sekaligus. */
const KNOWN_CHARACTERISTICS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
];

const CHUNK = 128;
const MIN_CHUNK = 20; // batas BLE 4.0 sebelum MTU dinegosiasikan
const CHUNK_DELAY = 20;
const CONNECT_TIMEOUT = 12_000;
const WRITE_TIMEOUT = 5_000;

/** "FF00" atau UUID lengkap → UUID lengkap huruf kecil; null bila tidak valid. */
export function normalizeUuid(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/^0x/, '');
  if (/^[0-9a-f]{4}$/.test(t)) return `0000${t}-0000-1000-8000-00805f9b34fb`;
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(t) ? t : null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const unreachable = () =>
  new PrinterError(
    'unreachable',
    'Printer tidak menjawab. Pastikan menyala dan berada di dekat HP.',
  );

const channelOf = (c: BluetoothRemoteGATTCharacteristic): PrinterChannel => ({
  serviceUuid: c.service.uuid,
  characteristicUuid: c.uuid,
});

export const sameChannel = (a: PrinterChannel | null, b: PrinterChannel | null) =>
  a?.serviceUuid === b?.serviceUuid && a?.characteristicUuid === b?.characteristicUuid;

export interface WebBluetoothConfig {
  saved: PrinterDevice | null;
  extraServices: string[];
}

export class WebBluetoothAdapter implements PrinterAdapter {
  /** Diisi dari pengaturan sebelum dipakai. */
  config: WebBluetoothConfig = { saved: null, extraServices: [] };
  /** Semua jalur tulis di printer yang sedang tersambung. */
  channels: PrinterChannel[] = [];

  private device: BluetoothDevice | null = null;
  private characteristic: BluetoothRemoteGATTCharacteristic | null = null;

  /** @param onDisconnect dipanggil saat sambungan putus tanpa diminta */
  constructor(private readonly onDisconnect: () => void = () => {}) {}

  static isSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

  /** Printer yang sedang dipakai, untuk disimpan di pengaturan. */
  get current(): PrinterDevice | null {
    if (!this.device) return null;
    return {
      id: this.device.id,
      name: this.device.name ?? 'Printer tanpa nama',
      channel: this.characteristic && channelOf(this.characteristic),
    };
  }

  isConnected() {
    return !!this.characteristic && !!this.device?.gatt?.connected;
  }

  /**
   * Buka jendela pilihan printer. Harus dipanggil langsung dari ketukan pengguna.
   * @param name bila diisi, hanya printer dengan nama ini yang ditampilkan
   */
  async choose(name?: string) {
    if (!WebBluetoothAdapter.isSupported()) {
      throw new PrinterError('unsupported', 'Browser ini tidak mendukung printer Bluetooth.');
    }
    const optionalServices = [...new Set([...PRINTER_SERVICES, ...this.config.extraServices])];
    let device: BluetoothDevice;
    try {
      device = await navigator.bluetooth.requestDevice(
        name
          ? { filters: [{ name }], optionalServices }
          : { acceptAllDevices: true, optionalServices },
      );
    } catch (e) {
      throw chooserError(e);
    }
    if (this.device && this.device !== device) await this.disconnect();
    this.useDevice(device);
  }

  /** Ambil printer terakhir tanpa jendela pilihan, bila browser mengizinkan. */
  async restore(): Promise<boolean> {
    if (this.device) return true;
    const { saved } = this.config;
    if (!saved || !WebBluetoothAdapter.isSupported() || !navigator.bluetooth.getDevices) {
      return false;
    }
    const devices = await navigator.bluetooth.getDevices().catch(() => []);
    const device = devices.find((d) => d.id === saved.id);
    if (device) this.useDevice(device);
    return !!device;
  }

  async connect() {
    if (this.isConnected()) return;
    if (!(await this.restore()) || !this.device) {
      throw new PrinterError('needs_choice', 'Pilih printernya dulu.');
    }
    const { device } = this;
    if (!device.gatt) throw noChannel();
    let found: BluetoothRemoteGATTCharacteristic[];
    try {
      const gatt = device.gatt;
      found = await withTimeout(
        gatt.connect().then((server) => findWritable(server)),
        CONNECT_TIMEOUT,
      );
    } catch (e) {
      console.warn('Printer gagal tersambung', e);
      device.gatt.disconnect();
      throw unreachable();
    }
    this.channels = found.map(channelOf);
    const preferred = this.config.saved?.id === device.id ? this.config.saved.channel : null;
    const best =
      found.find((c) => preferred && sameChannel(channelOf(c), preferred)) ??
      [...found].sort((a, b) => score(b) - score(a))[0];
    if (!best) {
      device.gatt.disconnect();
      throw noChannel();
    }
    this.characteristic = best;
  }

  async disconnect() {
    this.characteristic = null;
    this.channels = [];
    this.device?.gatt?.disconnect();
  }

  /** Lupakan printer ini; berikutnya harus dipilih lagi. */
  forget() {
    this.device = null;
  }

  /** Kirim dalam potongan kecil; memori printer murah hanya beberapa ratus byte. */
  async write(bytes: Uint8Array) {
    let size = CHUNK;
    for (let at = 0; at < bytes.length;) {
      const target = this.characteristic;
      if (!target || !this.isConnected()) throw unreachable();
      const chunk = new Uint8Array(bytes.slice(at, at + size));
      try {
        await withTimeout(
          target.properties.writeWithoutResponse
            ? target.writeValueWithoutResponse(chunk)
            : target.writeValueWithResponse(chunk),
          WRITE_TIMEOUT,
        );
      } catch (e) {
        // Masih tersambung: kemungkinan potongannya terlalu besar untuk printer ini.
        if (this.isConnected() && size > MIN_CHUNK) {
          size = Math.max(MIN_CHUNK, size >> 1);
          continue;
        }
        console.warn('Printer gagal menerima data', e);
        throw unreachable();
      }
      at += chunk.length;
      if (at < bytes.length) await sleep(CHUNK_DELAY);
    }
  }

  private useDevice(device: BluetoothDevice) {
    if (this.device === device) return;
    this.device = device;
    this.characteristic = null;
    this.channels = [];
    device.addEventListener('gattserverdisconnected', () => {
      if (this.device !== device) return;
      const wasReady = !!this.characteristic;
      this.characteristic = null;
      if (wasReady) this.onDisconnect();
    });
  }
}

async function findWritable(server: BluetoothRemoteGATTServer) {
  const found: BluetoothRemoteGATTCharacteristic[] = [];
  let services: BluetoothRemoteGATTService[];
  try {
    services = await server.getPrimaryServices();
  } catch (e) {
    // NotFoundError = tidak ada satu pun layanan yang dikenal, bukan gangguan sambungan.
    if (e instanceof DOMException && e.name === 'NotFoundError') return found;
    throw e;
  }
  for (const service of services) {
    const characteristics = await service.getCharacteristics().catch(() => []);
    found.push(
      ...characteristics.filter((c) => c.properties.write || c.properties.writeWithoutResponse),
    );
  }
  return found;
}

const score = (c: BluetoothRemoteGATTCharacteristic) =>
  (KNOWN_CHARACTERISTICS.includes(c.uuid) ? 2 : 0) + (c.properties.writeWithoutResponse ? 1 : 0);

const noChannel = () =>
  new PrinterError('no_channel', 'Perangkat ini tidak membuka jalur cetak Bluetooth BLE.');

function chooserError(e: unknown): PrinterError {
  const { name = '', message = '' } = e instanceof Error ? e : {};
  if (/adapter|turned off|globally disabled/i.test(message)) {
    return new PrinterError('unreachable', 'Bluetooth HP sedang mati. Nyalakan dulu.');
  }
  if (name === 'NotFoundError') return new PrinterError('cancelled', 'Tidak ada printer dipilih.');
  console.warn('Pencarian printer gagal', e);
  return new PrinterError(
    'unsupported',
    'Izin Bluetooth ditolak. Izinkan "Perangkat di sekitar" untuk browser di pengaturan HP.',
  );
}
