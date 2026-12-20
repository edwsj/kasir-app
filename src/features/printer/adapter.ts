import type { PrinterChannel, PrinterDevice } from '@/db';
import { UserError } from '@/lib/errors';

export interface PrinterAdapter {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  write(bytes: Uint8Array): Promise<void>;
}

/** Yang dibutuhkan printerService di luar mengirim data; sama untuk PWA dan APK. */
export interface ManagedPrinterAdapter extends PrinterAdapter {
  /** Diisi dari pengaturan sebelum dipakai. */
  config: PrinterConfig;
  /** Semua jalur tulis BLE di printer yang sedang tersambung. */
  readonly channels: PrinterChannel[];
  /** Printer yang sedang dipakai, untuk disimpan di pengaturan. */
  readonly current: PrinterDevice | null;
  /** Bisa tersambung tanpa pengguna memilih printer dulu? */
  restore(): Promise<boolean>;
  /** Lupakan printer ini; berikutnya harus dipilih lagi. */
  forget(): void;
}

export interface PrinterConfig {
  saved: PrinterDevice | null;
  extraServices: string[];
}

export type PrinterErrorCode =
  /** Browser atau HP tidak punya Bluetooth yang bisa dipakai. */
  | 'unsupported'
  /** Pengguna menutup jendela pilihan printer. */
  | 'cancelled'
  /** Belum ada printer yang boleh dipakai; pengguna harus memilihnya. */
  | 'needs_choice'
  /** Izin Bluetooth belum diberikan, atau Bluetooth mati. */
  | 'not_ready'
  /** Printer tidak menjawab atau terputus. */
  | 'unreachable'
  /** Tersambung, tetapi tidak ada jalur tulis BLE. */
  | 'no_channel';

export class PrinterError extends UserError {
  constructor(
    readonly code: PrinterErrorCode,
    message: string,
  ) {
    super(message);
  }
}
