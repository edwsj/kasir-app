# Mengubah skema data

Data kasir hanya ada di HP pengguna. Migrasi yang salah tidak bisa diperbaiki dari jauh, jadi ikuti langkah ini setiap kali bentuk data berubah.

## Kapan perlu versi baru

| Perubahan                                               | Versi baru? |
| ------------------------------------------------------- | ----------- |
| Menambah tabel atau index                               | Ya          |
| Menambah kolom wajib di tabel yang sudah berisi         | Ya          |
| Mengganti nama, jenis, atau arti kolom                  | Ya          |
| Menambah kunci pengaturan yang punya nilai bawaan       | Tidak       |
| Menambah kolom opsional (`kolom?:`) yang boleh kosong   | Tidak       |
| Menambah nilai baru pada pilihan, mis. jenis `OrderLog` | Tidak       |

## Langkah

1. **Jangan mengubah versi yang sudah dirilis.** Tambahkan yang baru di bawahnya, di `src/db/db.ts`:

   ```ts
   // Versi 7: catatan singkat tentang apa yang berubah dan mengapa.
   since(7)
     ?.stores({ orders: '++id, &orderNo, ...' }) // hanya bila tabel atau index berubah
     .upgrade((tx) =>
       tx
         .table<Order>('orders')
         .toCollection()
         .modify((order) => {
           order.kolomBaru = null;
         }),
     );
   ```

2. Naikkan `SCHEMA_VERSION` di file yang sama.
3. Ubah tipenya di `src/db/types.ts`. Untuk kunci pengaturan, ubah juga `src/db/defaults.ts`.
4. Sesuaikan `REQUIRED` di `src/features/data/backup.ts` bila ada kolom wajib atau tabel baru.
5. Tambahkan tes "versi 6 → 7" di `src/db/db.test.ts`: isi database versi lama, buka dengan `KasirDB`, lalu periksa hasilnya.
6. Coba di HP yang berisi data lama, setelah membuat backup.

## Aturan

- Di dalam `upgrade`, `await` hanya untuk operasi database. Menunggu hal lain (`fetch`, `setTimeout`, membaca Blob) membuat transaksi ditutup dan migrasi gagal.
- `upgrade` harus aman untuk data yang tidak lengkap: pengguna bisa melompati beberapa versi sekaligus.
- Jangan menghapus kolom lama pada versi yang sama dengan penggantinya bila isinya masih mungkin diperlukan.
- Tabel baru: `parseBackup` menolak file tanpa tabel yang tercantum di `REQUIRED`. Untuk tabel yang belum ada di backup lama, periksa tabelnya hanya bila `schemaVersion` file sudah memuatnya.

## Hubungannya dengan file backup

File backup menyimpan `schemaVersion`. Saat dipulihkan:

- **Versi sama**: langsung diperiksa dan ditulis.
- **Versi lebih lama**: dimasukkan ke database sementara `kasir-fnb-restore` dengan skema lama, lalu dibuka dengan skema sekarang. Upgrade yang berjalan sama persis dengan yang dijalankan di HP pengguna, jadi tidak ada migrasi kedua yang harus ditulis.
- **Versi lebih baru**: ditolak dengan pesan untuk memperbarui aplikasi.

## Riwayat versi

| Versi | Perubahan                                                                       |
| ----- | ------------------------------------------------------------------------------- |
| 1     | Skema awal                                                                      |
| 2     | `menuItems.soldOutDate`: "Habis" berlaku harian, terpisah dari `active`         |
| 3     | Preset catatan bawaan diganti bila belum pernah diubah pengguna                 |
| 4     | `orders.kitchenSent` dan `kitchenPrintedAt` menggantikan `kitchenPrintedQty`    |
| 5     | `orders.paidAmount` dan `orders.split` untuk pembayaran dan split bill          |
| 6     | Index `orders.voidedAt` untuk riwayat dan laporan. Versi pertama yang di-backup |
