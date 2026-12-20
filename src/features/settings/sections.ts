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
  /** Belum dikerjakan; menampilkan halaman placeholder. */
  placeholder?: boolean;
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
    description: 'Kategori, sub kategori, dan tujuan cetak.',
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
    description: 'Info struk, pajak, service, pembulatan, QRIS.',
    icon: Store,
  },
  {
    path: 'printer',
    title: 'Printer',
    description: 'Sambungkan printer Bluetooth dan ukuran kertas.',
    icon: Printer,
    placeholder: true,
  },
  {
    path: 'data',
    title: 'Cadangan data',
    description: 'Simpan dan pulihkan data di perangkat ini.',
    icon: DatabaseBackup,
    placeholder: true,
  },
  {
    path: 'tentang',
    title: 'Tentang aplikasi',
    description: 'Versi, status offline, dan penyimpanan.',
    icon: Info,
  },
];
