import { create } from 'zustand';
import { isNative } from './platform';

interface DeviceState {
  /** null = belum diketahui / tidak didukung. */
  storagePersisted: boolean | null;
  wakeLockActive: boolean;
}

export const useDeviceStore = create<DeviceState>(() => ({
  storagePersisted: null,
  wakeLockActive: false,
}));

/** Minta browser tidak menghapus data saat memori HP penuh. */
export async function requestPersistentStorage() {
  if (!navigator.storage?.persist) return;
  try {
    const storagePersisted =
      (await navigator.storage.persisted()) || (await navigator.storage.persist());
    useDeviceStore.setState({ storagePersisted });
  } catch (error) {
    console.warn('Penyimpanan permanen tidak tersedia', error);
  }
}

/**
 * Jaga layar tetap menyala selama aplikasi tampil. Browser melepas kunci saat aplikasi
 * disembunyikan, jadi diminta lagi setiap kembali tampil. Sebagian perangkat menolak sebelum ada
 * sentuhan atau saat mode hemat baterai; sentuhan berikutnya mencoba lagi.
 */
export function keepScreenAwake() {
  if (isNative) {
    // MainActivity memasang FLAG_KEEP_SCREEN_ON, jadi tidak perlu Wake Lock.
    useDeviceStore.setState({ wakeLockActive: true });
    return;
  }
  if (!('wakeLock' in navigator)) return;
  let sentinel: WakeLockSentinel | null = null;
  let pending = false;

  const acquire = async () => {
    if (sentinel || pending || document.visibilityState !== 'visible') return;
    pending = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      sentinel = lock;
      useDeviceStore.setState({ wakeLockActive: true });
      lock.addEventListener('release', () => {
        sentinel = null;
        useDeviceStore.setState({ wakeLockActive: false });
      });
    } catch {
      // Ditolak sistem; dicoba lagi pada sentuhan berikutnya.
    } finally {
      pending = false;
    }
  };

  document.addEventListener('visibilitychange', () => void acquire());
  document.addEventListener('pointerdown', () => void acquire(), { passive: true });
  void acquire();
}
