import { Capacitor } from '@capacitor/core';

/** true di dalam APK Android, false di browser atau PWA. */
export const isNative = Capacitor.isNativePlatform();
