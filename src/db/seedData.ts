import type { PrintTarget } from './types';

interface SeedCategory {
  name: string;
  codePrefix: string;
  color: string;
  printTarget: PrintTarget;
  subcategories: { name: string; items: [name: string, price: number][] }[];
}

export const SEED_AREAS = [
  { name: 'Indoor', tables: ['Meja 1', 'Meja 2', 'Meja 3', 'Meja 4', 'Meja 5'] },
  { name: 'Outdoor', tables: ['Meja 6', 'Meja 7', 'Meja 8'] },
];

/** Menu contoh. Menu toko yang sebenarnya masuk lewat impor CSV, bukan lewat kode. */
export const SEED_MENU: SeedCategory[] = [
  {
    name: 'Makanan',
    codePrefix: 'MKN',
    color: '#b45309',
    printTarget: 'kitchen',
    subcategories: [
      {
        name: 'Nasi',
        items: [
          ['Nasi Goreng Spesial', 25_000],
          ['Nasi Ayam Geprek', 23_000],
          ['Nasi Putih', 6_000],
        ],
      },
      {
        name: 'Mie',
        items: [
          ['Mie Goreng Jawa', 22_000],
          ['Mie Kuah Telur', 20_000],
        ],
      },
    ],
  },
  {
    name: 'Minuman',
    codePrefix: 'MNM',
    color: '#0369a1',
    printTarget: 'bar',
    subcategories: [
      {
        name: 'Kopi',
        items: [
          ['Es Kopi Susu', 18_000],
          ['Kopi Hitam', 12_000],
          ['Cappuccino', 22_000],
        ],
      },
      {
        name: 'Teh',
        items: [
          ['Teh Manis', 8_000],
          ['Teh Tawar', 5_000],
        ],
      },
    ],
  },
  {
    name: 'Camilan',
    codePrefix: 'CML',
    color: '#7e22ce',
    printTarget: 'kitchen',
    subcategories: [
      {
        name: 'Gorengan',
        items: [
          ['Kentang Goreng', 18_000],
          ['Tahu Crispy', 15_000],
          ['Pisang Goreng', 15_000],
        ],
      },
      {
        name: 'Roti',
        items: [
          ['Roti Bakar Cokelat', 17_000],
          ['Roti Bakar Keju', 19_000],
        ],
      },
    ],
  },
];
