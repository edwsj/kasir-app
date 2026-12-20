import { UserError } from '@/lib/errors';

export interface PrinterAdapter {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  write(bytes: Uint8Array): Promise<void>;
}

export type PrinterErrorCode =
  /** Browser tidak punya Web Bluetooth. */
  | 'unsupported'
  /** Pengguna menutup jendela pilihan printer. */
  | 'cancelled'
  /** Belum ada printer yang boleh dipakai; pengguna harus memilihnya. */
  | 'needs_choice'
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
