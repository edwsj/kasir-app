import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface BluetoothState {
  supported: boolean;
  enabled: boolean;
  /** 'denied' = Android tidak akan bertanya lagi; harus lewat pengaturan HP. */
  permission: 'granted' | 'prompt' | 'denied';
  /** Android 11 ke bawah: scan BLE butuh izin lokasi dan lokasi HP menyala. */
  scanNeedsLocation: boolean;
}

export interface PairedDevice {
  address: string;
  name: string;
  /** Perangkat mengaku printer. Banyak printer murah tidak, jadi hanya untuk urutan. */
  isPrinter: boolean;
}

/** Sisi Android-nya: BluetoothClassicPlugin.kt. Galat membawa `code`, mis. 'DISABLED'. */
export interface BluetoothClassicPlugin {
  getState(): Promise<BluetoothState>;
  requestPermission(): Promise<BluetoothState>;
  enable(): Promise<BluetoothState>;
  openAppSettings(): Promise<void>;
  openBluetoothSettings(): Promise<void>;
  listPaired(): Promise<{ devices: PairedDevice[] }>;
  connect(options: { address: string }): Promise<void>;
  /** @param options.data byte dalam base64 */
  write(options: { data: string }): Promise<void>;
  disconnect(): Promise<void>;
  addListener(
    event: 'disconnected',
    listener: (event: { address: string }) => void,
  ): Promise<PluginListenerHandle>;
}

export const BluetoothClassic = registerPlugin<BluetoothClassicPlugin>('BluetoothClassic');
