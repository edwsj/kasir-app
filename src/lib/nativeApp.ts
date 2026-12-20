import { App } from '@capacitor/app';
import { isNative } from './platform';

/**
 * Di APK, tombol back Android tidak menutup aplikasi sendiri. Selama ada history, back berlaku sama
 * seperti di browser (menutup sheet dulu, lihat backStack.ts); setelah habis, aplikasi diperkecil
 * supaya printer tetap tersambung.
 */
export function handleNativeBack() {
  if (!isNative) return;
  void App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.minimizeApp();
  });
}
