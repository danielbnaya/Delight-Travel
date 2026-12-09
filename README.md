# Delight Travel

Aplikasi Android React Native untuk Expo Go dengan Expo SDK 57, sesuai versi di materi II3140. Struktur proyek memakai App.js dan src/components, src/screens, src/navigation, src/context, src/hooks, src/services, src/theme, src/utils, serta src/data.

## Jalankan di Android

1. Pakai Node.js LTS (minimal 22.13 pada lini 22) dan Expo Go yang mendukung SDK 57.
2. Sambungkan komputer dan ponsel ke Wi-Fi yang sama, lalu jalankan dari folder ini.

```powershell
npm ci
npm start
```

3. Pindai QR di Expo Go. Jika perangkat tidak dapat terhubung lewat LAN, jalankan `npm start -- --tunnel`.

Aplikasi memakai `https://sabeb.stei.fun/api` secara bawaan. Untuk memakai server lain, salin `.env.example` menjadi `.env`, ubah `EXPO_PUBLIC_API_URL`, lalu mulai ulang Expo. Nilai variabel tersebut terlihat oleh klien.

## Pemeriksaan

`npm run check` mengekspor bundle Android dan aset ke `dist/`. Ekspor Metro berbeda dari file APK. Dalam tahap Expo Go, APK yang terpasang di ponsel adalah Expo Go, dan aplikasi proyek dimuat dari Metro.

Masuk atau daftar, isi survei jika akun belum onboarding, lalu izinkan GPS atau cari nama kota. Dari tab Jelajah, buka destinasi, simpan tempat, dan buat rencana. Gunakan tab Profil untuk mengubah minat dan radius. Tampilan menggunakan data dari API, sehingga destinasi, foto yang tersedia, cuaca, dan jadwal mengikuti lokasi dan akun.

