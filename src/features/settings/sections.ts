import {
  Armchair,
  DatabaseBackup,
  FileSpreadsheet,
  Info,
  type LucideIcon,
  Printer,
  Store,
  Tags,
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
    title: 'Daftar menu',
    description: 'Ubah harga, tandai habis, tambah menu.',
    icon: UtensilsCrossed,
  },
  {
    path: 'kategori',
    title: 'Kategori',
    description: 'Kategori, sub kategori, dan urutannya.',
    icon: Tags,
  },
  {
    path: 'import-export',
    title: 'Import & export menu',
    description: 'Ubah banyak menu sekaligus lewat Excel.',
    icon: FileSpreadsheet,
  },
  {
    path: 'meja',
    title: 'Meja & area',
    description: 'Atur area, daftar meja, dan urutannya.',
    icon: Armchair,
  },
  {
    path: 'toko',
    title: 'Pengaturan toko',
    description: 'Info struk, pajak, service, preset catatan, QRIS.',
    icon: Store,
  },
  {
    path: 'printer',
    title: 'Printer',
    description: 'Sambungkan printer, ukuran kertas, tiket dapur.',
    icon: Printer,
  },
  {
    path: 'data',
    title: 'Cadangan data',
    description: 'Backup, pulihkan, dan reset data.',
    icon: DatabaseBackup,
  },
  {
    path: 'tentang',
    title: 'Tentang aplikasi',
    description: 'Versi, status offline, dan penyimpanan.',
    icon: Info,
  },
];
