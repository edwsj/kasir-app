import type { PrinterChannel } from '@/db';
import { PrinterError } from './adapter';

/** Bagian BLE yang sama untuk Web Bluetooth (PWA) dan plugin native (APK). */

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

export const CONNECT_TIMEOUT = 12_000;
const MAX_CHUNK = 128;
const MIN_CHUNK = 20; // batas BLE 4.0 sebelum MTU dinegosiasikan
const CHUNK_DELAY = 20;
const WRITE_TIMEOUT = 5_000;

/** "FF00" atau UUID lengkap → UUID lengkap huruf kecil; null bila tidak valid. */
export function normalizeUuid(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/^0x/, '');
  if (/^[0-9a-f]{4}$/.test(t)) return `0000${t}-0000-1000-8000-00805f9b34fb`;
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(t) ? t : null;
}

export const sameChannel = (a: PrinterChannel | null, b: PrinterChannel | null) =>
  a?.serviceUuid === b?.serviceUuid && a?.characteristicUuid === b?.characteristicUuid;

export const unreachable = () =>
  new PrinterError(
    'unreachable',
    'Printer tidak menjawab. Pastikan menyala dan berada di dekat HP.',
  );

export const noChannel = () =>
  new PrinterError('no_channel', 'Perangkat ini tidak membuka jalur cetak Bluetooth BLE.');

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export interface WritableChannel extends PrinterChannel {
  withoutResponse: boolean;
}

const score = (c: WritableChannel) =>
  (KNOWN_CHARACTERISTICS.includes(c.characteristicUuid) ? 2 : 0) + (c.withoutResponse ? 1 : 0);

/** Jalur pilihan pengguna bila ada, selain itu yang paling mungkin jalur cetak. */
export const pickChannel = <T extends WritableChannel>(
  found: T[],
  preferred: PrinterChannel | null,
) =>
  found.find((c) => preferred && sameChannel(c, preferred)) ??
  [...found].sort((a, b) => score(b) - score(a))[0];

/** Kirim dalam potongan kecil; memori printer murah hanya beberapa ratus byte. */
export async function sendInChunks(
  bytes: Uint8Array,
  link: {
    send: (chunk: Uint8Array<ArrayBuffer>) => Promise<void>;
    isConnected: () => boolean;
    maxChunk?: number;
  },
) {
  let size = Math.max(MIN_CHUNK, Math.min(MAX_CHUNK, link.maxChunk ?? MAX_CHUNK));
  for (let at = 0; at < bytes.length;) {
    if (!link.isConnected()) throw unreachable();
    const chunk = new Uint8Array(bytes.slice(at, at + size));
    try {
      await withTimeout(link.send(chunk), WRITE_TIMEOUT);
    } catch (e) {
      // Masih tersambung: kemungkinan potongannya terlalu besar untuk printer ini.
      if (link.isConnected() && size > MIN_CHUNK) {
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
