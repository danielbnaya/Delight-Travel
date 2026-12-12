# Delight Travel

Aplikasi Android yang merekomendasikan destinasi di Kota Bandung dan Kabupaten Bandung berdasarkan minat, jarak, dan cuaca. Pengguna dapat memilih jadwal hingga 16 hari termasuk hari ini, menyimpan destinasi, dan membuat rencana kunjungan.

Proyek kelompok **sabeb (K01)** untuk Teknologi Sistem Terintegrasi dan Pengembangan Aplikasi Web dan Mobile.

## Struktur repo

| Folder | Isi |
| --- | --- |
| [`mobile/`](mobile/) | Aplikasi React Native dengan Expo SDK 58 dan perantara untuk integrasi OnTime dan Bis.In. |
| [`backend/`](backend/) | API Delight Travel, database SQLite, dan konfigurasi Nginx serta Docker Compose untuk STB. |
| [`delight-connect/`](delight-connect/) | Layanan Trip Advice yang menggabungkan API Delight Travel, OnTime, dan Bis.In. |

## Jalankan aplikasi di Expo Go

Siapkan Node.js 22 LTS (minimal 22.13) atau 24 LTS (minimal 24.3), serta Expo Go yang mendukung SDK 58. Sambungkan ponsel dan komputer ke jaringan Wi-Fi yang sama.

```bash
cd mobile
npm ci
npm start
```

Pindai kode QR dari terminal dengan Expo Go. Jika ponsel sulit terhubung lewat LAN, jalankan `npm start -- --tunnel`.

Aplikasi memakai `https://sabeb.stei.fun/api` secara bawaan. Untuk alamat API lain, salin [`mobile/.env.example`](mobile/.env.example) ke `mobile/.env`, ubah `EXPO_PUBLIC_API_URL`, lalu mulai ulang Expo.

## API dan sumber data

- Nama, detail, dan lokasi destinasi berasal dari OpenStreetMap melalui Overpass dan Nominatim. Foto berasal dari data OSM serta Wikimedia.
- Prakiraan dari Open-Meteo dipakai untuk rekomendasi dan peringatan hujan sesuai tanggal dan periode kunjungan.
- OnTime memberi estimasi jam berangkat. Bis.In menyediakan rute, halte, dan simulasi kedatangan bus. Permintaan OnTime dan ETA Bis.In menggunakan perantara. Jika perantara memakai alamat terpisah, isi `EXPO_PUBLIC_PARTNER_API_URL`. Simpan key mitra di konfigurasi server.
- Kelompok lain dapat melihat [dokumentasi API publik](https://sabeb.stei.fun/api/docs) dan [panduan integrasi](backend/INTEGRASI.md). Endpoint foto tersedia di `GET /api/places/:id/photo`.

## Jalankan layanan Trip Advice

Dari folder `delight-connect/`, salin [`.env.example`](delight-connect/.env.example) menjadi `.env` dan isi konfigurasi API mitra.

```bash
npm ci
npm start
```

Buka dokumentasi layanan di `http://localhost:4000/docs` atau periksa status dependensi di `/health/deps`.

## Backend di STB

Gunakan [`backend/.env.example`](backend/.env.example) sebagai referensi konfigurasi. Sebelum memperbarui `core-service`, cadangkan SQLite dan gunakan `.env` produksi, volume data, serta konfigurasi gateway mitra yang sudah ada. Jalankan dari direktori yang berisi konfigurasi Docker Compose aktif di STB. Contoh konfigurasi tersedia di [`backend/docker-compose.yml`](backend/docker-compose.yml).

```bash
docker compose up -d --build core-service
docker compose ps
```

Periksa [status API](https://sabeb.stei.fun/api/health) dan [status gateway mitra](https://sabeb.stei.fun/api/partners/health) setelah layanan aktif. Agar batas mengikuti kawasan layanan, gunakan `SERVICE_AREA_ENABLED=true`. Mode foto bawaan `PHOTO_MODE=strict` menampilkan foto destinasi atau ilustrasi kategori. Mode `geo` dan `nearby` mengizinkan foto sekitar dengan cakupan yang lebih luas.

## Pengujian

Jalankan `npm ci` terlebih dahulu di setiap folder yang akan diuji.

| Perintah | Folder | Hasil |
| --- | --- | --- |
| `npm test` | `backend/core-service/` | Uji pipeline API, key mitra, batas wilayah, dan foto. |
| `npm test` | `delight-connect/` | Uji Trip Advice dan respons layanan mitra. |
| `npm run check` | `mobile/` | Ekspor bundle Android dan aset ke `dist/`. |
