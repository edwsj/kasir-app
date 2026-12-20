import type { PrinterChannel, PrinterDevice } from '@/db';
import { PrinterError, type ManagedPrinterAdapter, type PrinterConfig } from './adapter';
import {
  CONNECT_TIMEOUT,
  noChannel,
  pickChannel,
  PRINTER_SERVICES,
  sendInChunks,
  unreachable,
  withTimeout,
  type WritableChannel,
} from './ble';

interface WebChannel extends WritableChannel {
  characteristic: BluetoothRemoteGATTCharacteristic;
}

const plainChannel = ({ serviceUuid, characteristicUuid }: PrinterChannel): PrinterChannel => ({
  serviceUuid,
  characteristicUuid,
});

/** Printer BLE dari browser (PWA). */
export class WebBluetoothAdapter implements ManagedPrinterAdapter {
  config: PrinterConfig = { saved: null, extraServices: [] };
  channels: PrinterChannel[] = [];

  private device: BluetoothDevice | null = null;
  private channel: WebChannel | null = null;

  /** @param onDisconnect dipanggil saat sambungan putus tanpa diminta */
  constructor(private readonly onDisconnect: () => void = () => {}) {}

  static isSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

  get current(): PrinterDevice | null {
    if (!this.device) return null;
    return {
      id: this.device.id,
      name: this.device.name ?? 'Printer tanpa nama',
      channel: this.channel && plainChannel(this.channel),
    };
  }

  isConnected() {
    return !!this.channel && !!this.device?.gatt?.connected;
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
    let found: WebChannel[];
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
    this.channels = found.map(plainChannel);
    const { saved } = this.config;
    const best = pickChannel(found, saved?.id === device.id ? saved.channel : null);
    if (!best) {
      device.gatt.disconnect();
      throw noChannel();
    }
    this.channel = best;
  }

  async disconnect() {
    this.channel = null;
    this.channels = [];
    this.device?.gatt?.disconnect();
  }

  forget() {
    this.device = null;
  }

  async write(bytes: Uint8Array) {
    const { channel } = this;
    if (!channel) throw unreachable();
    await sendInChunks(bytes, {
      isConnected: () => this.isConnected(),
      send: (chunk) =>
        channel.withoutResponse
          ? channel.characteristic.writeValueWithoutResponse(chunk)
          : channel.characteristic.writeValueWithResponse(chunk),
    });
  }

  private useDevice(device: BluetoothDevice) {
    if (this.device === device) return;
    this.device = device;
    this.channel = null;
    this.channels = [];
    device.addEventListener('gattserverdisconnected', () => {
      if (this.device !== device) return;
      const wasReady = !!this.channel;
      this.channel = null;
      if (wasReady) this.onDisconnect();
    });
  }
}

async function findWritable(server: BluetoothRemoteGATTServer) {
  const found: WebChannel[] = [];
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
    for (const characteristic of characteristics) {
      const { write, writeWithoutResponse } = characteristic.properties;
      if (!write && !writeWithoutResponse) continue;
      found.push({
        serviceUuid: service.uuid,
        characteristicUuid: characteristic.uuid,
        withoutResponse: writeWithoutResponse,
        characteristic,
      });
    }
  }
  return found;
}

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
