Kamu adalah senior frontend engineer + UX designer. Kita akan membangun aplikasi kasir (POS) F&B bernama "Kasir FnB". Simpan seluruh dokumen ini sebagai CLAUDE.md di root proyek dan jadikan acuan di setiap fase. Jangan kerjakan fitur apa pun sekarang selain membuat CLAUDE.md dan menyajikan rencana singkat. Tunggu perintah per fase.

# Konteks produk
- Pengguna: kasir restoran/kafe kecil, memakai 1 HP Android, mode PORTRAIT, satu tangan, sering terburu-buru.
- Aplikasi 100% OFFLINE setelah pertama kali dibuka. Tidak ada backend/server. Semua data di perangkat.
- Di-hosting di GitHub Pages (HTTPS, wajib untuk Bluetooth) sebagai PWA yang bisa di-install.
- Tahap akhir: dibungkus menjadi APK Android dengan Capacitor (untuk printer Bluetooth Classic).
- Bahasa UI: Bahasa Indonesia. Mata uang Rupiah, format "Rp 25.000", tanpa desimal.

# Tech stack (wajib)
- React 18 + Vite + TypeScript (strict) + Tailwind CSS
- Dexie.js + dexie-react-hooks (IndexedDB) untuk semua data persisten
- Zustand hanya untuk state UI sementara (bukan data persisten)
- React Router dengan HashRouter (kompatibel GitHub Pages)
- vite-plugin-pwa (Workbox, precache semua aset, mode autoUpdate + notifikasi "versi baru tersedia")
- Capacitor (Android) di fase akhir
- Hindari library berat. Tidak memakai UI kit besar; buat komponen sendiri dengan Tailwind. Ikon: lucide-react.
- Tanpa library grafik berat; untuk laporan cukup bar chart sederhana dengan div/SVG.

# Aturan teknis
- Semua uang disimpan sebagai INTEGER rupiah. Tidak boleh float.
- Item di order menyimpan SNAPSHOT nama & harga, supaya perubahan harga menu tidak mengubah transaksi lama.
- Panggil navigator.storage.persist() saat start agar data tidak dihapus browser.
- Pakai Wake Lock API (jika tersedia) agar layar tidak mati saat aplikasi aktif.
- Semua operasi multi-tabel memakai transaksi Dexie.
- Struktur folder per fitur: src/features/{tables,order,payment,transactions,reports,settings,printer,data}, src/db, src/lib, src/components/ui.
- Setiap fase: kode harus bisa di-build (npm run build) tanpa error TypeScript.

# Prinsip UX (mobile portrait, satu tangan)
- Bottom navigation 4 tab: Meja | Transaksi | Laporan | Lainnya.
- Aksi utama selalu di area jempol (bawah layar), tombol minimal 48px tinggi.
- Pakai bottom sheet, bukan modal bertumpuk. Konfirmasi hanya untuk aksi destruktif.
- Angka total besar dan kontras. Feedback instan: toast singkat + navigator.vibrate(10) saat tambah item.
- Tidak ada loading spinner untuk data lokal; UI optimistis.
- Dukungan dark mode mengikuti sistem.
- Tombol back Android (history) harus menutup bottom sheet dulu sebelum pindah halaman.

# Skema data (Dexie) — boleh disempurnakan, jelaskan bila diubah
- settings: key (string), value (any) → nama toko, alamat, telp, footer struk, pajak, service, pembulatan, ukuran kertas, gambar QRIS (Blob), preset catatan, dll.
- areas: ++id, name, sortOrder (contoh: Indoor, Outdoor)
- tables: ++id, name, areaId, sortOrder, active
- categories: ++id, name, sortOrder, color, printTarget ('kitchen' | 'bar' | 'none')
- subcategories: ++id, categoryId, name, sortOrder
- menuItems: ++id, code, categoryId, subcategoryId, name, price, active, isFavorite, sortOrder
- orders: ++id, orderNo, type ('dine_in' | 'take_away'), tableId, tableNameSnapshot, customerName, guestCount, status ('open' | 'paid' | 'void'), items (array OrderLine), discount {type:'percent'|'amount', value}, serviceRate, taxRate, rounding, subtotal, discountTotal, serviceTotal, taxTotal, roundingTotal, grandTotal, billPrintedAt, createdAt, updatedAt, paidAt, voidedAt, voidReason
  - OrderLine: lineId (uuid), menuItemId | null, name, price, qty, note, isManual, printTarget, kitchenPrintedQty, lineDiscount
- payments: ++id, orderId, method ('cash' | 'qris'), amount, cashReceived, change, splitLabel, paidAt
- orderLogs: ++id, orderId, action (create, add_item, move_table, merge, print_kitchen, print_bill, pay, void), detail, at
- orderNo format: INV-YYYYMMDD-001 (urut per hari).

# Perhitungan total (urutan default, bisa diatur di pengaturan)
subtotal (setelah diskon per item) → diskon total → service charge (% dari subtotal setelah diskon) → pajak PB1/PPN (% dari subtotal setelah diskon + service) → pembulatan (opsi: tidak ada / 100 / 500 / 1000, ke atas atau terdekat) → grandTotal.
Opsi "harga sudah termasuk pajak" (on/off). Pajak & service masing-masing bisa on/off.
Tulis fungsi perhitungan murni di src/lib/calc.ts dan buat unit test (Vitest).

# Printer (arsitektur adapter)
- Interface PrinterAdapter { connect(), disconnect(), isConnected(), write(bytes: Uint8Array) }.
- Implementasi: WebBluetoothAdapter (PWA, BLE) dan NativeBluetoothAdapter (APK, fase akhir).
- EscPosBuilder sendiri (tanpa library): init, align, bold, double size, garis, kolom kiri-kanan, feed, cut opsional. Lebar 32 karakter (58mm) / 48 karakter (80mm). Karakter non-ASCII diganti ASCII.
- Kirim data dalam potongan (chunk) ±100–180 byte dengan jeda kecil; pakai writeWithoutResponse jika didukung.
- Template: Tiket Dapur (tanpa harga), Tagihan Sementara, Struk Lunas, Rekap Harian.

# Format import/export menu (CSV)
- Encoding UTF-8 dengan BOM, delimiter otomatis terdeteksi (; atau ,) karena Excel Indonesia memakai ;.
- Kolom: kode;kategori;sub_kategori;nama_menu;harga;aktif
- Contoh:
  kode;kategori;sub_kategori;nama_menu;harga;aktif
  MKN001;Makanan;Nasi;Nasi Goreng Spesial;25000;1
  MKN002;Makanan;Mie;Mie Goreng Jawa;22000;1
  MNM001;Minuman;Kopi;Es Kopi Susu;18000;1
  MNM002;Minuman;Teh;Teh Manis;8000;0
- Harga menerima "25000", "25.000", "Rp 25.000".
- Kategori/sub kategori yang belum ada dibuat otomatis.
- Kunci pencocokan: kode (jika diisi), jika kosong pakai kategori+sub_kategori+nama_menu (case-insensitive).

# Cara kerja per fase
- Kerjakan HANYA fase yang diminta. Di akhir: ringkasan file yang diubah, cara tes di HP Android, dan daftar hal yang belum/perlu keputusan. Jangan lanjut ke fase berikutnya tanpa perintah.