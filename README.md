# Automasi Pencatatan Dopa

Sistem pencatatan Dopamilk yang terintegrasi: kasir (POS) untuk **event tenant, mitra (SMPIT Salman Al-Farisi), dan outlet (Outlet Pertama)**, plus halaman **Admin** untuk stok gudang, belanja harian, HPP, BEP, bagi hasil investor, dan pool manajer. Logika hitungnya mengikuti file Excel "DOPAMILK - Master HPP, BEP & Skema Investor".

## Alur sistem

1. **Kasir (index.html)**: buat sesi baru, pilih jenis **Event / Mitra / Outlet**. Menu dan harga mengikuti lokasi: event pakai harga event (Signature 12k/13k), outlet pakai harga outlet dari Excel (Signature 10k/12k, Original, 1 Liter), Salman pakai menu Signature 14oz Rp7.000.
2. **Potong stok otomatis**: setiap cup yang dicatat memotong stok gudang pusat sesuai takaran resep (susu, SKM, powder, cup, sealer, sedotan, es, plastik, dll). Cup yang dibatalkan tidak memotong stok.
3. **Admin > Belanja**: catat setiap belanja (jumlah + total harga). Stok bertambah, dan HPP bulan itu memakai rata-rata harga beli + buffer susut per bahan.
4. **Admin > Stok**: saldo stok real-time, kapasitas "bisa buat berapa cup", status **BELI** saat stok di bawah batas (reorder point), simulasi target produksi + biaya belanja kekurangannya, dan **Hitung stok fisik** untuk stok awal/opname.
5. **Admin > Ringkasan**: omzet, HPP, margin, bagi hasil investor 8% (dari omzet cup asli), pool manajer 15% (dari total omzet), laba operasional, laba bersih setelah biaya tetap, BEP operasional/all-in/target investor, dan progres balik modal investor. Bisa diunduh jadi **PDF laporan keuangan bulanan**.
6. **Admin > HPP**: HPP 41 varian dan margin di tiap daftar harga. **Admin > Pengaturan**: modal investor, persentase, biaya tetap, lead time belanja, dll.
7. **Admin > Pengaturan > Backup data**: unduh semua data (.json) atau daftar penjualan untuk Excel (.csv). Simpan ke Google Drive seminggu sekali, karena paket gratis Supabase tidak punya backup otomatis.

**Peran akun**
- **Semua akun tim**: kasir, plus **Stok** (lihat & hitung stok fisik) dan **Belanja** (catat & hapus belanja), lewat tombol "Stok & belanja".
- **Admin / owner** (terdaftar di tabel `admins`): semua di atas + **Ringkasan keuangan, HPP, laba, data investor, pool manajer, Pengaturan**.
- Menambah admin: jalankan bagian bawah `supabase/migrate_akses_tim.sql` dengan email akun tersebut.

## Mengubah data master (`js/master.js`)
- **Harga jual per lokasi**: bagian `PRICES` (`event`, `outlet`, `salman`).
- **Lokasi tetap** yang muncul di pilihan Mitra/Outlet: bagian `LOCATIONS`. Lokasi baru juga bisa diketik lewat "Lokasi lain…".
- **Resep / takaran**: bagian `RECIPES`. Kopi Aren (Palm Sugar) Large belum ada takarannya di Excel, jadi sementara pakai takaran Reguler dengan cup 18oz.
- **Tombol voucher**: bagian `PROMOS`.
- Harga beli bahan **jangan** diubah di file ini, catat lewat Admin > Belanja.

## Fitur kasir

Alat catat order Dopamilk. Tap menu = 1 cup tercatat lengkap dengan jam:menit:detik. Selesai event, total cup dan omset langsung kelihatan dan bisa diunduh jadi PDF.

**Cara kerjanya:** aplikasi ini web statis (HTML/JS biasa, tanpa build). Kode ada di GitHub dan tampil lewat GitHub Pages. Datanya disimpan di HP dulu (instan, aman walau sinyal jelek), lalu otomatis dikirim ke Supabase kalau ada sinyal.

## Fitur

- Tap kartu menu = +1 Regular. Tombol **+ Large** di tiap kartu = +1 Large (Creamy dan Coffee +Rp2.000, Signature +Rp1.000).
- Tombol **−** di tiap kartu membatalkan pesanan terakhir menu itu. Setiap tap juga muncul notifikasi dengan tombol **Batal** (4,5 detik).
- **Riwayat**: semua pencatatan lengkap dengan jam:menit:detik, urut terbaru di atas. Tiap baris bisa **Hapus** atau **Pulihkan**. Pesanan yang dihapus tidak benar-benar hilang (hanya ditandai batal), jadi jejaknya tetap ada.
- Baris yang menu dan ukurannya sama dan masuk dalam 3 detik dari sebelumnya diberi tanda **⚠ mirip dobel**. Itu untuk mengecek tap dobel. Selang waktunya bisa diubah di `js/config.js`.
- **Pembayaran Cash / QRIS**: pilih metode di bar bawah (di laptop: di panel samping), lalu tiap tap menu dicatat dengan metode yang sedang aktif. Pilihan terakhir diingat di perangkat itu. Salah pilih? Ketuk chip **Cash/QRIS** di baris Riwayat untuk menggantinya. Omset Cash dan QRIS tampil di header, Rekap, dan PDF.
- **Potongan / voucher**: baris tombol di atas "Riwayat" berisi **Normal**, **Voucher 10%**, **Lainnya** (persen bebas), dan **Sekali/Terus**. Pilih potongan, lalu tap menu: cup itu otomatis dihitung setelah potongan. Bawaannya **Sekali** (potongan hangus setelah 1 tap, jadi tidak lupa dimatikan). Pilih **Terus** kalau semua pembeli di event itu dapat potongan. Salah catat? Ketuk chip promo di baris Riwayat untuk menambah, mengganti, atau menghapus potongan. Total omset yang tampil sudah setelah potongan. Rekap dan PDF menampilkan total potongan, omset sebelum dan sesudah potongan, serta kolom Promo di rincian.
- Jam real-time dan tanggal di header, plus nama event dan tanggal event.
- **Rekap & PDF**: total cup, total omset, rekap per metode bayar, rekap per menu, rincian per pencatatan. PDF-nya berisi info event, ringkasan, rekap Cash/QRIS, rekap per menu, dan rincian jam (lengkap dengan kolom Bayar). Baris yang dibatalkan ditandai BATAL dan tidak dihitung.
- **Tampilan menyesuaikan layar.** HP (portrait dan landscape), tablet, dan laptop punya tata letak sendiri. Di laptop atau tablet landscape besar, panel **Pencatatan terbaru** selalu terlihat di samping menu (lengkap dengan tombol Hapus), jadi tidak perlu buka popup Riwayat. Di HP dan tablet portrait, tombol Riwayat dan Rekap ada di bar bawah.
- Bisa dipakai tanpa sinyal setelah dibuka sekali (Add to Home Screen).
- Kalau dipakai di 2 HP sekaligus (login akun yang sama), angkanya tampil real-time di keduanya.

## Setup (sekali saja)

### 1. Supabase
1. Buat project baru di supabase.com.
2. Buka **SQL Editor > New query**, paste seluruh isi `supabase/schema.sql`, klik **Run**.
3. Buka **Authentication > Users > Add user > Create new user**. Isi email dan password, lalu centang *Auto Confirm User*. Ini akun login aplikasi, bisa dipakai bareng kasir lain.
4. Buka **Authentication > Sign In / Providers** dan matikan **Allow new users to sign up**, supaya orang lain tidak bisa mendaftar sendiri.
5. Buka **Project Settings > API**, lalu salin **Project URL** dan **anon public key**.

### 2. VS Code
1. Buka folder ini di VS Code.
2. Edit `js/config.js`, isi `SUPABASE_URL` dan `SUPABASE_ANON_KEY`.
3. Coba di laptop: install ekstensi **Live Server**, klik kanan `index.html`, pilih **Open with Live Server**. Tanpa ekstensi, jalankan `python -m http.server 8000` di terminal lalu buka `http://localhost:8000`.
4. Anon key boleh ada di GitHub karena data dilindungi login dan RLS. Jangan pernah memasukkan `service_role` key.

### 3. GitHub Pages
1. Buat repo baru di GitHub (public atau private).
2. Di terminal VS Code jalankan:
   ```
   git init
   git add .
   git commit -m "Dopamilk Event POS"
   git branch -M main
   git remote add origin https://github.com/USERNAME/NAMA-REPO.git
   git push -u origin main
   ```
3. Buka repo > **Settings > Pages**. Pilih Source: **Deploy from a branch**, branch **main**, folder **/ (root)**, lalu Save.
4. Tunggu 1 sampai 2 menit. Alamatnya `https://USERNAME.github.io/NAMA-REPO/`.

### 4. Sebelum hari-H
1. Buka alamat Pages di HP kasir **saat ada wifi**, lalu login sekali.
2. Tambahkan ke layar utama: Chrome ke menu ⋮ > *Add to Home screen*, Safari ke Share > *Add to Home Screen*.
3. Buat event tes, coba tap beberapa menu, cek di **Table Editor** Supabase bahwa datanya masuk, lalu hapus event tes.
4. Pastikan jam HP diatur otomatis (Automatic date & time), karena jam pencatatan memakai jam HP.

### Update ke sistem terintegrasi (multi-lokasi, stok, keuangan)
1. Buka **SQL Editor > New query**, paste isi `supabase/migrate_integrasi.sql`.
2. Di bagian paling bawah file itu, ganti `EMAIL_ADMIN@gmail.com` dengan email login akun owner (tambahkan email manajer kalau perlu, dipisah koma: `lower('a@gmail.com'), lower('b@gmail.com')`).
3. Klik **Run**. Hasil di bawah harus menampilkan email admin. Kalau kosong, emailnya belum cocok dengan yang ada di Authentication > Users.
4. Push kode terbaru ke GitHub, buka aplikasi dua kali.
5. Login dengan akun admin, buka tombol **Admin: stok & keuangan**, lalu **Stok > Hitung stok fisik** untuk mengisi stok awal gudang.
6. Jalankan juga `supabase/migrate_akses_tim.sql` supaya akun tim bisa membuka Stok & Belanja (keuangan tetap khusus admin).

Jalankan SQL ini **sebelum** kode baru dipakai. Kalau belum, pencatatan baru tidak bisa terkirim ke cloud (tetap aman tersimpan di HP).

### Update privilege, reward musyrif, marketing, ShopeeFood / GoFood
Jalankan `supabase/migrate_program.sql` di SQL Editor project kasir **sebelum** kode baru dipakai.
- Tombol **Privilege** di kasir: Fitri (1 Reguler gratis per pekan), Dopa Fams (Rp6.000), Musyrif (reward 7 cup dan voucher dari Dashboard PNDI), Marketing (cup gratis).
- Cup gratis memotong stok, tidak dihitung cup terjual, dan HPP-nya menjadi beban. Dopa Fams tetap dihitung omset.
- **Admin > Program**: rekap per program dan catatan biaya marketing berupa uang.
- Nama dan harga Dopa Fams diatur di `PROGRAM` dalam `js/master.js`.

### Pesanan PNDI otomatis masuk kasir
Jalankan `supabase/migrate_pndi.sql` lebih dulu. Pesanan harian di Dashboard PNDI dengan tanggal mulai `PNDI_MULAI` (`js/config.js`) masuk sebagai sesi "Pesanan PNDI" per tanggal. Sinkron berjalan saat Kasir atau Admin terbuka di perangkat yang juga login Dashboard PNDI. Statusnya ada di Admin > Program.

### SOP purchasing (ROP per bahan)
Jalankan `supabase/migrate_purchasing.sql` lebih dulu. **Admin > Beli** menampilkan bahan yang harus dibeli hari ini per jalur (sales, Shopee, PO cup, lokal). Batas dan jumlah order bawaan ada di `ROP` dalam `js/master.js`; admin bisa mengubahnya di tab Beli.

### Update untuk fitur potongan / voucher
Buka **SQL Editor > New query**, paste isi `supabase/migrate_discount.sql`, lalu **Run**. Jalankan **sebelum** kode baru dipakai, kalau tidak pengiriman ke cloud akan gagal. Aman dijalankan berulang, dan data lama otomatis tanpa potongan.

Untuk menambah promo lain (misalnya 15%), tambah satu baris di `PROMOS` dalam `js/master.js`.

### Update dari versi sebelumnya (fitur Cash/QRIS)
Kalau database Supabase sudah dibuat sebelum fitur pembayaran ada, buka **SQL Editor > New query**, paste isi `supabase/migrate_payment.sql`, lalu **Run**. Aman dijalankan berulang, dan data lama otomatis tercatat sebagai Cash. Setelah itu push kode terbaru ke GitHub.

## Pakai di event

1. Isi **nama event / tenant** dan tanggal, lalu **Mulai catat order**.
2. Pilih **Cash** atau **QRIS** di bar bawah, lalu tap menu setiap ada pesanan. Ganti metode kapan saja sesuai pembeli berikutnya. Salah tap? Tekan **Batal** di notifikasi, atau **−** di kartu menu.
3. Ragu ada dobel? Buka **Riwayat** dan lihat jam serta tanda ⚠.
4. Selesai: **Rekap & PDF**, lalu **Unduh PDF**. Setelah itu **Akhiri event** (event bisa dibuka lagi kapan saja).

Kalau layar tiba-tiba ter-refresh atau aplikasi tertutup, aplikasi langsung kembali ke event yang sedang berjalan.

## Ubah menu atau harga

Semua ada di `js/master.js` bagian `PRICES` (harga per jenis lokasi: event, outlet, salman). Untuk harga promo event, ubah angkanya sebelum event, lalu push ulang ke GitHub. Harga tiap pesanan disimpan saat di-tap, jadi laporan lama tidak berubah kalau harga diganti nanti.

## Catatan

- **Update aplikasi**: setelah push versi baru, perubahan muncul pada pembukaan kedua (karena cache offline).
- **Hapus event** hanya menyembunyikan dari daftar. Datanya tetap ada di Supabase.
- **Struktur**: `index.html`, `css/style.css`, `js/` (config, menu, util, store, cloud, pdf, app), `js/vendor/` (jsPDF dan supabase-js disimpan lokal supaya tetap jalan offline), `supabase/schema.sql` + `supabase/migrate_payment.sql`, `sw.js` + `manifest.webmanifest` (mode offline dan Add to Home Screen).
