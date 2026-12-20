import {
  Armchair,
  DatabaseBackup,
  type LucideIcon,
  Percent,
  Printer,
  QrCode,
  Store,
  UtensilsCrossed,
} from 'lucide-react';

export interface MoreSection {
  path: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

export const MORE_SECTIONS: MoreSection[] = [
  {
    path: 'menu',
    title: 'Menu & kategori',
    description: 'Tambah, ubah, dan impor daftar menu.',
    icon: UtensilsCrossed,
  },
  {
    path: 'meja',
    title: 'Meja & area',
    description: 'Atur area dan daftar meja.',
    icon: Armchair,
  },
  {
    path: 'toko',
    title: 'Info toko & struk',
    description: 'Nama toko, alamat, dan catatan kaki struk.',
    icon: Store,
  },
  {
    path: 'pajak',
    title: 'Pajak, service & pembulatan',
    description: 'Tarif dan cara pembulatan total.',
    icon: Percent,
  },
  {
    path: 'qris',
    title: 'QRIS',
    description: 'Gambar QRIS untuk pembayaran.',
    icon: QrCode,
  },
  {
    path: 'printer',
    title: 'Printer',
    description: 'Sambungkan printer Bluetooth dan ukuran kertas.',
    icon: Printer,
  },
  {
    path: 'data',
    title: 'Cadangan data',
    description: 'Simpan dan pulihkan data di perangkat ini.',
    icon: DatabaseBackup,
  },
];
