# LaundryPOS

Aplikasi web kasir dan pelacakan operasional laundry. Antarmuka berbahasa Indonesia, responsif untuk meja kasir desktop maupun petugas yang memakai ponsel, dan dapat dipasang sebagai PWA pada browser yang mendukung.

## Fitur

- **Navigasi sesuai alur laundry**: Sidebar desktop memuat Dashboard, Pesanan, Pelanggan, Laporan, Data Master yang dapat diperluas, dan Pengaturan. Tombol Transaksi Baru berada di halaman Pesanan; navigasi bawah ponsel memuat Beranda, Pesanan, Pelanggan, dan Lainnya.
- **Dashboard tindakan**: pesanan siap diambil yang belum lunas, melewati estimasi, dan belum diambil melewati ambang hari.
- **Transaksi multi-layanan**: data pelanggan, keranjang beberapa layanan, pilihan kecepatan dinamis, jumlah per kg/pcs/m², harga snapshot, estimasi otomatis, catatan, dan pembayaran awal.
- **Tracking satu arah**: Diterima → Antrian → Dicuci → Dikeringkan → Disetrika → Dikemas → Siap diambil → Selesai. Tahap produksi yang dilewati mengikuti konfigurasi tiap layanan. Status dapat diurungkan oleh petugas yang sama selama delapan detik.
- **Pembayaran terpisah dari status cucian**: Belum bayar, DP, atau Lunas, dengan riwayat jumlah, metode tunai/transfer/QRIS, waktu, dan petugas.
- **Serah-terima**: wajib verifikasi kode invoice atau nama pengambil. Pesanan yang belum lunas hanya dapat diserahkan jika Pemilik menyetujui secara eksplisit.
- **Invoice cetak**: invoice dapat dicetak sesudah transaksi dibuat dan bukti pengambilan dapat dicetak setelah cucian diserahterimakan.
- **Rak dan nota WhatsApp**: lokasi rak tampil pada pesanan dan nota. Nota berisi daftar layanan, total, pembayaran, sisa tagihan, estimasi, dan pesan siap diambil.
- **Pelanggan**: cari, tambah, dan ubah data berdasarkan nomor telepon; data pelanggan lama dapat terisi saat transaksi baru.
- **Komplain**: catat luntur, hilang, rusak, atau lainnya dan perbarui status penanganan.
- **Laporan dan tutup kas**: rekap harian menurut metode bayar, jumlah pesanan, uang tunai fisik, dan selisih kas per petugas.
- **Data Master Pemilik**: halaman terpisah untuk layanan, pengguna, dan kecepatan laundry. Kecepatan memiliki pengali tarif dan durasi yang dapat ditambah atau diubah.
- **Administrasi SaaS Super Owner**: halaman sidebar **Kelola Cabang & Toko** untuk mengelola tenant dan cabang, serta halaman terpisah **Master Data Pemilik** untuk CRUD akun login dan penugasan pemilik ke cabang. Satu akun Owner hanya dapat ditugaskan ke satu cabang dan aksesnya dibatasi pada cabang tersebut. Cabang dan akun Owner dinonaktifkan secara non-destruktif agar riwayat operasional tetap tersimpan.
- **Pengaturan Pemilik**: ambang peringatan cucian belum diambil.
- **Akun dan hak akses**: Pemilik, Kasir, dan Petugas cuci. Sesi memakai cookie HttpOnly; kata sandi di-hash.
- **Sinkronisasi lintas perangkat**: perangkat memakai server dan basis data yang sama. Daftar pesanan diperbarui setiap 30 detik dan saat tab aktif kembali.
- **PWA responsif**: mendukung pemasangan melalui browser; koneksi ke server tetap diperlukan untuk membaca dan menyimpan data.

## Teknologi

- Next.js 16 App Router dan React
- TypeScript, Tailwind CSS v4, dan lucide-react
- Prisma ORM 6 dan MySQL
- Zod untuk validasi request

## Persiapan lokal

Persyaratan: Node.js/npm, MySQL (misalnya Laragon), dan database `laundry_db`. Jalankan perintah dari folder root proyek.

1. Nyalakan MySQL di Laragon (atau layanan MySQL lain), lalu buat database kosong:

   ```sql
   CREATE DATABASE laundry_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

   Jalankan SQL tersebut melalui HeidiSQL, phpMyAdmin, atau konsol MySQL.

2. Pasang dependensi:

   ```powershell
   npm install
   ```

3. Salin template environment ke `.env` menggunakan PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   Buka `.env`, lalu sesuaikan `DATABASE_URL` dengan username dan kata sandi MySQL lokal. Isi kredensial Super Owner dan dua Owner (`SUPER_OWNER_*`, `OWNER_*`, dan `OWNER2_*`) dengan email berbeda serta kata sandi kuat minimal 12 karakter. Ganti placeholder tenant/toko kedua bila diperlukan. Jangan gunakan nilai placeholder di deployment. Jika kata sandi MySQL berisi karakter khusus seperti `@`, `:`, `/`, atau `#`, encode karakter tersebut untuk URL.

4. Buat Prisma Client, terapkan migrasi, dan isi data awal:

   ```powershell
   npx prisma generate
   npx prisma migrate deploy
   npx prisma db seed
   ```

   Seed memastikan ada dua tenant SaaS beserta toko dan Owner masing-masing, serta satu akun Super Owner global, semuanya dari `.env`. Seed mengisi katalog contoh layanan dan kecepatan untuk kedua tenant. Akun yang sudah ada tidak diubah atau diaktifkan ulang oleh seed; perubahan kata sandi dan status akun dilakukan melalui prosedur pengelolaan akun. Seed tidak membuat akun pelanggan dengan kata sandi: pelanggan saat ini hanya berupa data kontak dan belum memiliki role, portal, atau alur login. Seed tidak lagi membuat akun petugas contoh dengan kata sandi bawaan. Pada database yang pernah memakai seed lama, outlet dan data lama dipertahankan; tinjau outlet lama agar jumlah tenant/outlet sesuai sebelum produksi.

   Migrasi Prisma:

   - `20261115003126_init` — skema awal layanan, pelanggan, dan pesanan.
   - `20261115060000_business_workflows` — tambahan alur kerja, pembayaran, akun, dan data operasional secara aditif.
   - `20261115070000_status_undo_marker` — penanda riwayat untuk membedakan perubahan status yang diurungkan.
   - `20261115092200_laundry_speed_tiers` — master kecepatan dan snapshot nama kecepatan pada item order.
   - `20261117061509_multi_store_super_owner` — toko dan keanggotaan pengguna.
   - `20261118182000_saas_multi_tenant_phase2` — tenant, paket, fitur, dan batas data tenant.
   - `20261118193000_rbac_permissions` — peran tambahan dan izin khusus pengguna.
   - `20261128140000_cash_closure_outlet_scope` — keunikan tutup kas per tenant, outlet, tanggal, dan petugas.

   Migrasi bersifat aditif dan tidak menghapus order lama: status `PENDING` dipetakan ke `QUEUED`, harga item lama disalin sebagai snapshot, dan order lama yang telah lunas diberi catatan pembayaran historis. Gunakan `prisma migrate deploy` untuk menerapkan migrasi; jangan reset database yang berisi data operasional.

5. Jalankan server pengembangan:

   ```bash
   npm run dev
   ```

   Buka [http://localhost:3000](http://localhost:3000), lalu masuk memakai `OWNER_EMAIL` dan `OWNER_PASSWORD` yang diatur di `.env`. Jika port 3000 sudah dipakai, Next.js akan memilih port lain dan menampilkannya di terminal.

   `.env` berisi rahasia lokal dan jangan dimasukkan ke Git. Template `.env.example` hanya berisi placeholder dan boleh dibagikan.

### Akses melalui ponsel

Jalankan server di jaringan lokal:

```bash
npm run dev -- --hostname 0.0.0.0
```

Sambungkan ponsel ke Wi-Fi yang sama dan buka `http://ALAMAT-IP-KOMPUTER:3000`. Izinkan akses pada Windows Firewall jika diminta. Untuk PWA di deployment publik gunakan HTTPS. PWA tidak menyediakan penyimpanan offline atau sinkronisasi saat terputus dari server.

## Rute utama

| Rute | Kegunaan |
| --- | --- |
| `/` | Dashboard tindakan dan ringkasan |
| `/orders/new` | Transaksi baru |
| `/orders` | Daftar, pencarian, serta filter pesanan |
| `/orders/[id]` | Detail, timeline, pembayaran, komplain, serah-terima, dan cetak invoice/bukti pengambilan |
| `/customers` | Data pelanggan |
| `/reports` | Laporan harian dan tutup kas |
| `/master-data/services` | Master layanan (Pemilik) |
| `/master-data/users` | Master pengguna dan peran (Pemilik) |
| `/master-data/speeds` | Master kecepatan laundry (Pemilik) |
| `/settings` | Ambang cucian belum diambil (Pemilik) |
| `/login` | Masuk |

## API inti

| Method | Endpoint | Kegunaan |
| --- | --- | --- |
| `GET`, `POST` | `/api/orders` | Daftar pesanan dan transaksi baru |
| `GET`, `PATCH` | `/api/orders/[id]` | Detail, transisi status, pembayaran, dan urungkan status |
| `GET`, `POST`, `PATCH` | `/api/services` dan `/api/services/[id]` | Master layanan |
| `GET`, `POST`, `PATCH` | `/api/speeds` dan `/api/speeds/[id]` | Master kecepatan laundry |
| `GET`, `POST`, `PATCH` | `/api/customers` dan `/api/customers/[id]` | Data pelanggan |
| `GET`, `POST`, `PATCH` | `/api/staff` dan `/api/staff/[id]` | Akun dan peran (Pemilik) |
| `GET`, `PATCH` | `/api/settings` | Ambang cucian belum diambil |
| `GET` | `/api/reports/daily`, `/api/reports/dashboard` | Laporan dan tindakan dashboard |
| `GET`, `POST` | `/api/cash-closures` | Rekap dan tutup kas harian |
| `GET` | `/api/tenants` | Daftar tenant SaaS (Super Owner) |
| `GET`, `POST` | `/api/stores/owners` | Daftar atau buat akun Owner cabang (Super Owner) |
| `PATCH`, `DELETE` | `/api/stores/owners/[id]` | Ubah kredensial atau nonaktifkan akun Owner (Super Owner) |

Pengelolaan tenant, pemilihan akun Owner, dan penonaktifan cabang hanya tersedia untuk Super Owner. Penghapusan cabang/akun Owner menonaktifkan akses dan mencabut sesi login; order, pembayaran, serta riwayat tidak dihapus.

## Validasi

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

Tes integrasi tenant mengubah fixture database bernama `test-tenant-*`. Tes tersebut hanya berjalan jika `TEST_DATABASE_URL` menunjuk ke database MySQL khusus yang disposable; jangan arahkan ke database operasional. Tanpa variabel itu, tes integrasi dilewati dan hanya tes tanpa database yang berjalan.

Kecepatan dikonfigurasi sebagai pengali terhadap tarif dasar dan durasi dasar layanan; nilai tarif serta durasi aktual disimpan sebagai snapshot pada order. Nilai awal Express adalah pengali tarif 1,5 dan pengali durasi 0,5. Tes domain mencakup transisi status, kalkulasi keranjang multi-item/kecepatan, serah-terima, dan aturan waktu urungkan status.

## Batasan

Aplikasi memerlukan koneksi jaringan ke server dan basis data yang sama. Belum mencakup mode offline, push notification, atau antar-jemput.

## Keputusan sebelum produksi

- Tetapkan aturan masa trial dan grace period. `trialEndsAt` saat ini belum mengubah akses; pembatasan hanya mengikuti status tenant yang tersimpan.
- Tinjau harga contoh layanan pada seed, harga paket SaaS, nilai fitur/batas kuota bawaan, dan apakah pembatalan tetap mengonsumsi kuota order. Nilai-nilai tersebut belum menjadi keputusan komersial yang tervalidasi.
- Tetapkan kebijakan refund/pengembalian pembayaran dan retensi/penghapusan order. Penghapusan order saat ini menghapus riwayat terkait secara permanen melalui cascade.
