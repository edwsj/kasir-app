# Kasir FnB

Aplikasi kasir (POS) restoran dan kafe untuk HP Android. Berjalan 100% offline setelah pertama kali dibuka; semua data tersimpan di perangkat.

Aturan produk dan teknis ada di [CLAUDE.md](CLAUDE.md).

## Menjalankan di komputer

Butuh Node.js 22.12 atau lebih baru.

| Perintah          | Fungsi                                                         |
| ----------------- | -------------------------------------------------------------- |
| `npm install`     | Pasang dependensi                                              |
| `npm run dev`     | Server pengembangan (tanpa service worker)                     |
| `npm run build`   | Cek TypeScript dan build ke `dist/`                            |
| `npm run preview` | Jalankan hasil build, termasuk service worker dan mode offline |
| `npm test`        | Unit test (Vitest)                                             |
| `npm run lint`    | ESLint                                                         |
| `npm run format`  | Rapikan kode dengan Prettier                                   |

## Deploy ke GitHub Pages

1. Buat repo kosong di GitHub, lalu push proyek ini ke branch `main`.
2. Di repo: **Settings → Pages → Build and deployment → Source**, pilih **GitHub Actions**.
3. Buka tab **Actions** dan tunggu "Deploy ke GitHub Pages" selesai. Bila push pertama gagal karena langkah 2 belum dilakukan, jalankan ulang dari sana.
4. Aplikasi tersedia di `https://<user>.github.io/<nama-repo>/`.

Setiap push ke `main` akan menjalankan lint, test, build, lalu deploy.

`base` di `vite.config.ts` mengikuti nama repo secara otomatis. Untuk domain sendiri, tambahkan `env: BASE_PATH: /` pada langkah build di `.github/workflows/deploy.yml`.

GitHub Pages pada akun gratis memerlukan repo publik. Jangan menaruh menu atau harga asli di kode; simpan di `data-lokal/`, yang diabaikan git.

## Tes di HP Android

1. Buka alamat GitHub Pages di Chrome Android.
2. Menu ⋮ → **Tambahkan ke layar utama** → **Instal**.
3. Buka dari ikon, lalu cek **Lainnya → Tentang aplikasi**: "Siap dipakai offline" harus **Ya**.
4. Tutup aplikasi, nyalakan mode pesawat, lalu buka lagi. Semua halaman harus tetap terbuka.
5. Ketuk sebuah meja, lalu tekan tombol back: panel tertutup dulu, halaman tidak berpindah.

## Versi baru

Versi baru diunduh di latar belakang. Banner "Versi baru tersedia" muncul dan kasir memilih kapan memuat ulang; jika diabaikan, versi baru dipakai saat aplikasi dibuka lagi.

## Mengubah banyak harga lewat Excel

1. **Lainnya → Import & export menu → Export**, lalu buka file CSV-nya di Excel.
2. Ubah kolom `harga`. Jangan mengubah kolom `kode`, karena itu kunci pencocokannya.
3. Simpan sebagai **CSV UTF-8**, bukan .xlsx.
4. **Pilih file CSV**, periksa perubahannya, lalu **Simpan**.

Kolom `aktif`: 1 = dijual, 0 = tidak dijual lagi. Status "Habis" hanya berlaku hari itu dan tidak ikut diekspor.

"Tambah & perbarui" tidak menghapus apa pun. "Ganti semua menu" menghapus menu yang tidak ada di file, dan hanya bisa disimpan bila tidak ada baris error.

## Data awal

Saat pertama kali dibuka, database diisi data contoh dari `src/db/seedData.ts`: 2 area, 8 meja, 3 kategori, 6 sub kategori, dan 15 menu. Menu toko yang sebenarnya dimasukkan lewat impor CSV (lihat di bawah). Pengisian hanya terjadi sekali. Untuk mengulanginya saat pengembangan, hapus data situs di browser.

## Backup dan perubahan skema

Pengguna membuat dan memulihkan backup di **Lainnya → Cadangan data**. Yang diunduh berakhiran `.json`; yang dibagikan berakhiran `.json.txt`, karena Chrome tidak mengizinkan berbagi file `.json`. Isinya sama.

Sebelum mengubah bentuk data, baca [docs/migrasi-data.md](docs/migrasi-data.md).
