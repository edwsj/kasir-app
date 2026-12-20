import type { SettingsMap } from './types';

export const DEFAULT_SETTINGS: SettingsMap = {
  storeName: 'Kasir FnB',
  storeAddress: '',
  storePhone: '',
  receiptFooter: 'Terima kasih atas kunjungan Anda',
  taxEnabled: false,
  taxRate: 10,
  taxInclusive: false,
  serviceEnabled: false,
  serviceRate: 5,
  roundingStep: 0,
  roundingMode: 'nearest',
  paperWidth: 58,
  splitOrderTickets: false,
  qrisImage: null,
  notePresets: ['Pedas', 'Tidak pedas', 'Tanpa es', 'Sedikit gula', 'Dibungkus'],
};
