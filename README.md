# Kasir FnB

Aplikasi kasir (POS) restoran dan kafe untuk HP Android. Berjalan 100% offline setelah pertama kali dibuka; semua data tersimpan di perangkat.

Aturan produk dan teknis ada di [CLAUDE.md](CLAUDE.md).

## Menjalankan di komputer

Butuh Node.js 22.12 atau lebih baru.

| Perintah               | Fungsi                                                         |
| ---------------------- | -------------------------------------------------------------- |
| `npm install`          | Pasang dependensi                                              |
| `npm run dev`          | Server pengembangan (tanpa service worker)                     |
| `npm run build`        | Cek TypeScript dan build ke `dist/`                            |
| `npm run preview`      | Jalankan hasil build, termasuk service worker dan mode offline |
| `npm test`             | Unit test (Vitest)                                             |
| `npm run lint`         | ESLint                                                         |
| `npm run format`       | Rapikan kode dengan Prettier                                   |
| `npm run android:sync` | Build lalu salin ke proyek Android                             |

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

## APK Android

APK berisi aplikasi yang sama, ditambah printer **Bluetooth Classic** yang tidak bisa dijangkau browser. Butuh Android 7 ke atas, dengan _Android System WebView_ versi 111 ke atas (perbarui lewat Play Store bila tampilannya rusak).

| Bagian                          | Letak                                                       |
| ------------------------------- | ----------------------------------------------------------- |
| Pengaturan Capacitor            | `capacitor.config.ts`                                       |
| Plugin Bluetooth Classic (SPP)  | `android/app/src/main/java/…/BluetoothClassicPlugin.kt`     |
| Pengiriman data dan batas waktu | `android/app/src/main/java/…/SppLink.kt`                    |
| Simpan dan bagikan file         | `android/app/src/main/java/…/AppFilesPlugin.kt`             |
| Pemilih adapter printer         | `src/features/printer/printerService.ts`                    |
| Printer BLE di APK              | plugin `@capacitor-community/bluetooth-le`                  |
| Ikon dan splash                 | `android/app/src/main/res/drawable/ic_receipt.xml` (vektor) |

### Persiapan

Pasang [Android Studio](https://developer.android.com/studio) beserta **Android SDK Platform 36**. Java sudah termasuk di dalamnya. Jangan terima tawaran "Upgrade Android Gradle Plugin": versinya mengikuti Capacitor 8.

### Build debug (untuk mencoba)

1. `npm install`, lalu `npm run android:sync`. Ulangi perintah kedua setiap kali kode di `src/` berubah.
2. `npx cap open android` membuka proyeknya di Android Studio. Tunggu sinkronisasi Gradle selesai.
3. Di HP: **Setelan → Tentang ponsel**, ketuk **Nomor build** 7 kali, lalu nyalakan **Opsi developer → Debugging USB**. Sambungkan kabel USB dan setujui pertanyaannya.
4. Pilih HP di Android Studio, lalu tekan **Run ▶**.

Tanpa kabel: **Build → Build APK(s)**, lalu kirim `android/app/build/outputs/apk/debug/app-debug.apk` ke HP dan buka. Android akan meminta izin memasang aplikasi dari sumber itu.

Lewat PowerShell, dari folder `android`:

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat testDebugUnitTest assembleDebug
```

### Build release (untuk dipakai di toko)

1. Buat kunci penanda tangan, **sekali saja**. Perintah ini menanyakan kata sandi:

   ```powershell
   & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "$HOME\kasir-fnb.jks" -alias kasir -keyalg RSA -keysize 2048 -validity 10000
   ```

2. Buat `android/keystore.properties`. Pakai garis miring `/` pada letak file:

   ```properties
   storeFile=C:/Users/NAMA/kasir-fnb.jks
   storePassword=KATA_SANDI
   keyAlias=kasir
   keyPassword=KATA_SANDI
   ```

3. Naikkan `version` di `package.json`, misalnya dari `0.1.0` ke `0.2.0`. Nomor versi APK mengikutinya.
4. `npm run android:sync`, lalu `.\gradlew.bat assembleRelease` dari folder `android`, atau **Build → Generate Signed App Bundle or APK** di Android Studio.
5. Hasilnya `android/app/build/outputs/apk/release/app-release.apk`. Bila namanya `app-release-unsigned.apk`, langkah 2 belum terbaca dan APK itu tidak bisa dipasang.

> **Simpan `kasir-fnb.jks` dan kata sandinya di dua tempat yang aman.** Tanpa kunci yang sama, versi baru tidak bisa dipasang di atas versi lama; aplikasi harus dihapus dulu, dan semua datanya ikut terhapus. Keduanya diabaikan git; jangan pernah di-commit.

APK debug dan release memakai kunci berbeda, jadi yang satu tidak bisa dipasang di atas yang lain. Buat backup sebelum menggantinya. APK tidak memperbarui diri sendiri: pasang file baru di atas yang lama, dan datanya tetap ada.

### Memindahkan data dari PWA ke APK

PWA dan APK menyimpan data di tempat terpisah, walaupun di HP yang sama.

1. Tutup semua pesanan yang masih berjalan, atau pastikan tidak ada yang sedang mengubahnya.
2. Di PWA: **Lainnya → Cadangan data → Simpan di HP ini**.
3. Pasang APK, lalu buka **Lainnya → Cadangan data → Pilih file backup**. Filenya ada di folder Download.
4. Cocokkan jumlah transaksi dan menunya, lalu pulihkan.
5. Buka **Lainnya → Printer** dan pilih printernya lagi. Pilihan printer tidak ikut pindah.
6. Cocokkan omzet di **Laporan**. Setelah itu hapus PWA dari layar utama, supaya transaksi tidak tercatat di dua tempat.

### Menyambungkan printer

1. Nyalakan printer, lalu pasangkan di pengaturan Bluetooth HP. PIN biasanya `0000` atau `1234`.
2. Di aplikasi: **Lainnya → Printer → Izinkan Bluetooth**, tab **Classic (sudah di-pair)**, ketuk nama printernya.
3. **Tes cetak**.

Printer yang tidak bisa dipasangkan dicari lewat tab **BLE (scan)**. Di Android 11 ke bawah, pencarian ini membutuhkan izin lokasi dan Lokasi yang menyala; itu aturan Android, dan lokasinya tidak dipakai.

## Versi baru

Di PWA, versi baru diunduh di latar belakang. Banner "Versi baru tersedia" muncul dan kasir memilih kapan memuat ulang; jika diabaikan, versi baru dipakai saat aplikasi dibuka lagi.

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

Pengguna membuat dan memulihkan backup di **Lainnya → Cadangan data**. Yang diunduh berakhiran `.json`; yang dibagikan berakhiran `.json.txt`, karena Chrome tidak mengizinkan berbagi file `.json`. Isinya sama. Dari APK, keduanya berakhiran `.json`.

Sebelum mengubah bentuk data, baca [docs/migrasi-data.md](docs/migrasi-data.md).
