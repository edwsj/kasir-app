import { create } from 'zustand';
import { isNative } from './platform';

interface PwaState {
  /** Service worker versi baru sudah aktif; halaman ini masih versi lama. */
  updateReady: boolean;
  /** Semua aset tersimpan, aplikasi bisa dibuka tanpa internet. */
  offlineReady: boolean;
}

export const usePwaStore = create<PwaState>(() => ({ updateReady: false, offlineReady: false }));

const UPDATE_INTERVAL = 60 * 60 * 1000;

/**
 * Mode autoUpdate: versi baru diunduh dan diaktifkan sendiri di latar belakang, tetapi halaman
 * TIDAK dimuat ulang otomatis. Kasir memilih waktunya lewat banner, atau otomatis mendapat versi
 * baru saat aplikasi dibuka lagi.
 *
 * Konsekuensi: precache lama dibuang begitu versi baru aktif, jadi aplikasi harus tetap satu
 * bundel. Jangan memakai React.lazy / import() tanpa meninjau ulang strategi ini.
 */
export function registerServiceWorker() {
  if (isNative) {
    // Semua aset ada di dalam APK; service worker justru menahan versi lama setelah APK diperbarui.
    usePwaStore.setState({ offlineReady: true });
    return;
  }
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;

  // Kunjungan pertama juga memicu controllerchange; itu pemasangan, bukan pembaruan.
  let hadController = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (hadController) usePwaStore.setState({ updateReady: true });
    hadController = true;
  });

  void sw.ready.then(() => usePwaStore.setState({ offlineReady: true }));

  const base = import.meta.env.BASE_URL;
  sw.register(`${base}sw.js`, { scope: base })
    .then((registration) => {
      const check = () => {
        if (navigator.onLine) registration.update().catch(() => undefined);
      };
      setInterval(check, UPDATE_INTERVAL);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    })
    .catch((error: unknown) => console.error('Gagal memasang service worker', error));
}
