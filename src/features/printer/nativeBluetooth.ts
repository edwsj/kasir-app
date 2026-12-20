import { BleClient, type BleClientInterface } from '@capacitor-community/bluetooth-le';
import type { PrinterChannel, PrinterDevice } from '@/db';
import { PrinterError, type ManagedPrinterAdapter, type PrinterConfig } from './adapter';
import {
  CONNECT_TIMEOUT,
  noChannel,
  pickChannel,
  sendInChunks,
  unreachable,
  type WritableChannel,
} from './ble';
import {
  BluetoothClassic,
  type BluetoothClassicPlugin,
  type PairedDevice,
} from './bluetoothClassic';

/** Generic Access & Attribute: bisa ditulisi, tetapi isinya nama perangkat, bukan jalur cetak. */
const SYSTEM_SERVICES = /^0000180[01]-/;

const notReady = (message: string) => new PrinterError('not_ready', message);

/** Galat plugin Android → pesan untuk kasir. */
export function nativeError(e: unknown): PrinterError {
  if (e instanceof PrinterError) return e;
  const { code = '', message = '' } = (e ?? {}) as { code?: string; message?: string };
  if (code === 'NO_PERMISSION' || /permission/i.test(message)) {
    return notReady('Izin Bluetooth belum diberikan. Buka Lainnya → Printer.');
  }
  if (code === 'DISABLED') return notReady('Bluetooth HP sedang mati. Nyalakan dulu.');
  if (code === 'UNSUPPORTED' || /not (supported|available)/i.test(message)) {
    return new PrinterError('unsupported', 'HP ini tidak mendukung jenis Bluetooth tersebut.');
  }
  console.warn('Printer gagal', e);
  return unreachable();
}

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

type Ble = Pick<
  BleClientInterface,
  | 'initialize'
  | 'connect'
  | 'disconnect'
  | 'getServices'
  | 'getMtu'
  | 'write'
  | 'writeWithoutResponse'
  | 'isLocationEnabled'
  | 'requestLEScan'
  | 'stopLEScan'
>;

interface OpenLink {
  device: PrinterDevice;
  /** Hanya BLE. */
  channel?: WritableChannel;
  maxChunk?: number;
}

/** Printer di APK: Bluetooth Classic lewat plugin sendiri, BLE lewat bluetooth-le. */
export class NativeBluetoothAdapter implements ManagedPrinterAdapter {
  config: PrinterConfig = { saved: null, extraServices: [] };
  channels: PrinterChannel[] = [];

  /** Printer yang baru dipilih; belum disimpan sampai berhasil tersambung. */
  private picked: PrinterDevice | null = null;
  private link: OpenLink | null = null;
  /** Naik setiap pemutusan, supaya percobaan yang masih berjalan tidak dianggap berhasil. */
  private generation = 0;
  private listening = false;

  constructor(
    private readonly onDisconnect: () => void = () => {},
    private readonly classic: BluetoothClassicPlugin = BluetoothClassic,
    private readonly ble: Ble = BleClient,
  ) {}

  get current() {
    return this.link?.device ?? null;
  }

  isConnected() {
    return !!this.link;
  }

  async restore() {
    return !!this.target;
  }

  /** Printer dari browser tidak punya `transport`; pengenalnya tidak berlaku di APK. */
  private get target(): PrinterDevice | null {
    return this.picked ?? (this.config.saved?.transport ? this.config.saved : null);
  }

  /** Tentukan printer berikutnya; null = kembali ke yang tersimpan. */
  pick(device: PrinterDevice | null) {
    this.picked = device;
  }

  async connect() {
    if (this.link) return;
    const device = this.target;
    if (!device) throw new PrinterError('needs_choice', 'Pilih printernya dulu.');
    const generation = ++this.generation;
    try {
      await this.checkReady();
      const link = await (device.transport === 'classic'
        ? this.openClassic(device)
        : this.openBle(device));
      if (generation !== this.generation) {
        void this.close(device);
        throw unreachable();
      }
      this.link = link;
      this.config.saved = link.device;
      this.picked = null;
    } catch (e) {
      throw nativeError(e);
    }
  }

  /** Sambungan otomatis tidak boleh memunculkan pertanyaan izin; itu tugas halaman Printer. */
  private async checkReady() {
    const { supported, permission, enabled } = await this.classic.getState();
    if (!supported) throw { code: 'UNSUPPORTED' };
    if (permission !== 'granted') throw { code: 'NO_PERMISSION' };
    if (!enabled) throw { code: 'DISABLED' };
  }

  private async openClassic(device: PrinterDevice): Promise<OpenLink> {
    if (!this.listening) {
      this.listening = true;
      await this.classic.addListener('disconnected', ({ address }) => this.lost(address));
    }
    await this.classic.connect({ address: device.id });
    this.channels = [];
    return { device };
  }

  private async openBle(device: PrinterDevice): Promise<OpenLink> {
    await this.ble.initialize({ androidNeverForLocation: true });
    await this.ble.connect(device.id, (id) => this.lost(id), { timeout: CONNECT_TIMEOUT });
    const found = (await this.ble.getServices(device.id))
      .filter((service) => !SYSTEM_SERVICES.test(service.uuid))
      .flatMap((service) =>
        service.characteristics
          .filter((c) => c.properties.write || c.properties.writeWithoutResponse)
          .map((c) => ({
            serviceUuid: service.uuid,
            characteristicUuid: c.uuid,
            withoutResponse: c.properties.writeWithoutResponse,
          })),
      );
    const channel = pickChannel(found, device.channel);
    if (!channel) {
      await this.close(device);
      throw noChannel();
    }
    this.channels = found.map(({ serviceUuid, characteristicUuid }) => ({
      serviceUuid,
      characteristicUuid,
    }));
    const { serviceUuid, characteristicUuid } = channel;
    // Tanpa balasan, Android memotong diam-diam kiriman yang melebihi MTU (3 byte untuk header).
    const mtu = await this.ble.getMtu(device.id).catch(() => 23);
    return {
      device: { ...device, channel: { serviceUuid, characteristicUuid } },
      channel,
      maxChunk: mtu - 3,
    };
  }

  async disconnect() {
    this.generation += 1;
    const device = this.link?.device ?? this.target;
    this.link = null;
    this.channels = [];
    if (device) await this.close(device);
  }

  private async close(device: PrinterDevice) {
    const closing =
      device.transport === 'classic' ? this.classic.disconnect() : this.ble.disconnect(device.id);
    await closing.catch(() => {}); // sudah terputus
  }

  forget() {
    this.picked = null;
  }

  async write(bytes: Uint8Array) {
    const { link } = this;
    if (!link) throw unreachable();
    const { device, channel, maxChunk } = link;
    if (!channel) {
      try {
        await this.classic.write({ data: toBase64(bytes) });
      } catch (e) {
        this.lost(device.id);
        throw nativeError(e);
      }
      return;
    }
    const send = channel.withoutResponse ? 'writeWithoutResponse' : 'write';
    await sendInChunks(bytes, {
      isConnected: () => this.link === link,
      maxChunk,
      send: (chunk) =>
        this.ble[send](
          device.id,
          channel.serviceUuid,
          channel.characteristicUuid,
          new DataView(chunk.buffer),
        ),
    });
  }

  private lost(id: string) {
    if (this.link?.device.id !== id) return;
    this.link = null;
    this.channels = [];
    this.onDisconnect();
  }
}

// ---- Mencari printer ----

export const fromPaired = ({ address, name }: PairedDevice): PrinterDevice => ({
  id: address,
  name,
  channel: null,
  transport: 'classic',
});

/** Perangkat yang sudah dipasangkan; yang mengaku printer lebih dulu. */
export async function listPaired(
  classic: Pick<BluetoothClassicPlugin, 'listPaired'> = BluetoothClassic,
): Promise<PrinterDevice[]> {
  const { devices } = await classic.listPaired();
  return devices
    .sort((a, b) => Number(b.isPrinter) - Number(a.isPrinter) || a.name.localeCompare(b.name))
    .map(fromPaired);
}

/**
 * Cari printer BLE. Di Android 11 ke bawah, panggilan pertama memunculkan pertanyaan izin lokasi.
 * @returns fungsi untuk berhenti mencari
 */
export async function scanBle(
  needsLocation: boolean,
  onFound: (device: PrinterDevice) => void,
  ble: Ble = BleClient,
): Promise<() => Promise<void>> {
  await ble.initialize({ androidNeverForLocation: true });
  if (needsLocation && !(await ble.isLocationEnabled())) {
    throw notReady('Nyalakan Lokasi HP dulu. Android 11 ke bawah mewajibkannya untuk mencari BLE.');
  }
  await ble.requestLEScan({}, ({ device, localName }) => {
    const name = device.name ?? localName;
    // Tanpa nama, pengguna tidak punya cara mengenali printernya di antara perangkat sekitar.
    if (name) onFound({ id: device.deviceId, name, channel: null, transport: 'ble' });
  });
  return () => ble.stopLEScan().catch(() => {});
}
