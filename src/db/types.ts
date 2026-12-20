/**
 * Konvensi:
 * - semua uang = integer rupiah
 * - semua waktu = epoch milidetik (number), supaya bisa di-index dan diurutkan
 */

export type PrintTarget = 'kitchen' | 'bar' | 'none';
export type OrderType = 'dine_in' | 'take_away';
export type OrderStatus = 'open' | 'paid' | 'void';
export type PaymentMethod = 'cash' | 'qris';
export type PaperWidth = 58 | 80;
export type RoundingStep = 0 | 100 | 500 | 1000;
export type RoundingMode = 'up' | 'nearest';

export interface Area {
  id: number;
  name: string;
  sortOrder: number;
}

export interface DiningTable {
  id: number;
  name: string;
  areaId: number;
  sortOrder: number;
  active: boolean;
}

export interface Category {
  id: number;
  name: string;
  sortOrder: number;
  /** Warna hex, mis. "#b45309". */
  color: string;
  printTarget: PrintTarget;
}

export interface Subcategory {
  id: number;
  categoryId: number;
  name: string;
  sortOrder: number;
}

export interface MenuItem {
  id: number;
  code: string;
  categoryId: number;
  subcategoryId: number | null;
  name: string;
  price: number;
  /** false = tidak dijual lagi. Untuk habis sementara, pakai soldOutDate. */
  active: boolean;
  isFavorite: boolean;
  /** Tanggal (YYYYMMDD) menu ditandai habis; hanya berlaku hari itu. */
  soldOutDate: string | null;
  sortOrder: number;
}

export interface Discount {
  type: 'percent' | 'amount';
  value: number;
}

export interface OrderLine {
  lineId: string;
  /** null untuk item manual. */
  menuItemId: number | null;
  /** Snapshot: tidak ikut berubah bila menu diubah. */
  name: string;
  price: number;
  qty: number;
  note: string;
  isManual: boolean;
  printTarget: PrintTarget;
  kitchenPrintedQty: number;
  lineDiscount: Discount | null;
}

export interface Order {
  id: number;
  /** INV-YYYYMMDD-001, urut per hari. */
  orderNo: string;
  type: OrderType;
  tableId: number | null;
  tableNameSnapshot: string;
  customerName: string;
  guestCount: number | null;
  status: OrderStatus;
  items: OrderLine[];
  discount: Discount | null;
  /** Persen, 0 bila nonaktif. */
  serviceRate: number;
  /** Persen, 0 bila nonaktif. */
  taxRate: number;
  /** Harga item sudah termasuk pajak; taxTotal hanya informasi. */
  taxInclusive: boolean;
  rounding: { step: RoundingStep; mode: RoundingMode };
  subtotal: number;
  discountTotal: number;
  serviceTotal: number;
  taxTotal: number;
  roundingTotal: number;
  grandTotal: number;
  billPrintedAt: number | null;
  createdAt: number;
  updatedAt: number;
  paidAt: number | null;
  voidedAt: number | null;
  voidReason: string;
}

export interface Payment {
  id: number;
  orderId: number;
  method: PaymentMethod;
  amount: number;
  cashReceived: number | null;
  change: number;
  splitLabel: string;
  paidAt: number;
}

export type OrderAction =
  | 'create'
  | 'add_item'
  | 'remove_item'
  | 'move_table'
  | 'merge'
  | 'print_kitchen'
  | 'print_bill'
  | 'pay'
  | 'void';

export interface OrderLog {
  id: number;
  orderId: number;
  action: OrderAction;
  detail: string;
  at: number;
}

/** Semua kunci pengaturan beserta tipenya. */
export interface SettingsMap {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  receiptFooter: string;
  taxEnabled: boolean;
  taxRate: number;
  taxInclusive: boolean;
  serviceEnabled: boolean;
  serviceRate: number;
  roundingStep: RoundingStep;
  roundingMode: RoundingMode;
  paperWidth: PaperWidth;
  /**
   * true: tiket pesanan dipisah per printTarget (Dapur, Bar). false: satu tiket berisi semua item
   * yang printTarget-nya bukan 'none'.
   */
  splitOrderTickets: boolean;
  qrisImage: Blob | null;
  notePresets: string[];
}

export type SettingKey = keyof SettingsMap;

export interface SettingRow {
  key: SettingKey;
  value: SettingsMap[SettingKey];
}
