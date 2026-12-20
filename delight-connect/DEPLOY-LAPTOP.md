# Menjalankan Delight Connect di laptop (di luar STB) + Cloudflare quick tunnel

Delight Connect adalah layanan integrasi DELIGHT TRAVEL ke OnTime dan Bis.In. Sesuai aturan tugas, layanan ini **tidak** berjalan di STB. STB tetap melayani API utama `https://sabeb.stei.fun/api`. Laptop dibuka ke internet lewat Cloudflare quick tunnel (`*.trycloudflare.com`), tanpa akun dan tanpa domain.

```
APK ──HTTPS──► https://xxxx.trycloudflare.com ──► laptop: delight-connect :4000 ──► OnTime  (duotrio.stei.fun)
                                                                            ├─► Bis.In  (bisin.stei.fun)
                                                                            └─► DELIGHT (sabeb.stei.fun, cek sesi /auth/me)
```

> **Penting:** URL trycloudflare berubah setiap kali kontainer cloudflared dibuat ulang, Docker dimulai ulang, atau laptop restart/tidur lama. Setiap URL berubah, URL di aplikasi juga harus diganti (Expo Go: ubah `.env`; APK: build ulang). Saat hari demo, jalankan tunnel lebih dulu, lalu build APK, dan **jangan matikan laptop atau Docker** sampai demo selesai.

Jangan pakai token tunnel `sabeb.stei.fun` dari STB di laptop. Token itu akan menjadikan laptop konektor kedua untuk domain STB, sehingga request API utama bisa nyasar ke laptop.

## 1. Siapkan konfigurasi (PowerShell)

Ekstrak `Delight-Travel-dengan-delight-connect.zip` (misalnya ke `C:\tubes\Delight-Travel`), atau `git apply delight-connect-integrasi.patch` di salinan repo lokal.

```powershell
cd C:\tubes\Delight-Travel\delight-connect
copy .env.example .env
notepad .env
```

Isi dua key di `.env` dengan nilai yang sama seperti di `/root/tubes-delighttravel/.env.partner` STB. File ini sudah di-`.gitignore`, jadi jangan di-commit atau ditempel di chat.

| Variabel | Isi |
| --- | --- |
| `BISIN_API_KEY` | Key `bisin_...` dari tim Bis.In (label "delight travel") |
| `ONTIME_API_KEY` | Key kelompok dari tim OnTime (min. 32 karakter), **atau** isi `ONTIME_EMAIL` + `ONTIME_PASSWORD` akun uji |

## 2. Jalankan (Docker Desktop harus menyala)

```powershell
docker compose --profile tunnel up -d --build
docker compose ps
docker compose logs delight-connect          # baris [config]: Bis.In key: ada, OnTime: key/login
```

Ambil URL publiknya:

```powershell
docker compose logs cloudflared | findstr trycloudflare
```

Contoh hasil: `https://kata-kata-acak.trycloudflare.com`. Selanjutnya disebut `HOST`.

Tanpa Docker: jalankan `npm ci; npm start` di satu terminal, lalu `cloudflared tunnel --url http://localhost:4000` di terminal lain (pasang dengan `winget install Cloudflare.cloudflared`). URL muncul di keluaran terminal kedua.

## 3. Periksa (PowerShell, pakai `curl.exe`)

```powershell
curl.exe https://HOST/health
curl.exe https://HOST/health/deps                                  # delight, bisin, ontime harus ok:true
curl.exe https://HOST/api/partners/health                          # ontime:true, bisin:true
curl.exe "https://HOST/api/partners/bisin/arrivals?stop_id=abc"    # tanpa token harus 401
```

Uji dengan login (akun demo DELIGHT):

```powershell
$login = Invoke-RestMethod -Method Post -Uri https://sabeb.stei.fun/api/auth/login -ContentType 'application/json' -Body '{"email":"<akun demo>","password":"<password>"}'
$h = @{ Authorization = "Bearer $($login.token)" }
$t = (Get-Date).AddHours(3).ToString("yyyy-MM-ddTHH:mm:ss") + "+07:00"
$body = @{ origin=@(-6.8915,107.6107); destination=@(-6.9025,107.6188); vehicle='motorcycle'; targetArrival=$t } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri https://HOST/api/partners/ontime/predict -Headers $h -ContentType 'application/json' -Body $body
curl.exe "https://HOST/trip-advice?place_id=<id destinasi>&from_lat=-6.8915&from_lng=107.6107"
curl.exe https://HOST/logs/recent
```

`$t` mengandaikan jam laptop memakai WIB. Dokumentasi interaktif tersedia di `https://HOST/docs`.

## 4. Sambungkan aplikasi mobile

- **Expo Go (uji cepat):** isi `EXPO_PUBLIC_PARTNER_API_URL=https://HOST/api` di `mobile/.env`, lalu jalankan `npx expo start -c`. Kalau URL berubah, ganti lalu ulangi `-c`.
- **APK:** ganti `https://GANTI-HOSTNAME-DELIGHT-CONNECT/api` di `mobile/eas.json` dengan `https://HOST/api`, lalu `cd mobile; npx eas-cli build -p android --profile preview`. APK hanya bekerja selama URL itu masih hidup.

Di aplikasi, coba "Lihat Saran OnTime" (formulir Rencana Kunjungan) dan kartu Akses Bus. Panggilannya harus muncul di `https://HOST/logs/recent`.

## 5. Bukti untuk laporan dan demo (TST-5, P2)

- `logs\calls.jsonl` di laptop berisi setiap panggilan ke OnTime, Bis.In, dan DELIGHT (waktu, status, durasi, tanpa key).
- Ambil screenshot `/health/deps`, `/logs/recent`, `docker compose ps`, dan layar aplikasi.
- Untuk demo kegagalan, jalankan `docker compose stop delight-connect`. Aplikasi harus menampilkan "Delight Connect tidak dapat dihubungi", tidak crash. Kembalikan dengan `docker compose start delight-connect`. **Jangan** hentikan kontainer cloudflared, karena URL-nya akan berubah.

## Ketahanan yang sudah ada

| Kondisi | Perilaku |
| --- | --- |
| Belum login / token salah | 401 `unauthorized` / `invalid_session`; mitra tidak dipanggil |
| OnTime/Bis.In timeout atau 5xx | 503 `partner_unavailable` + `retry_after_seconds` |
| Key mitra ditolak (401/403) | 503 `partner_credentials`, tidak di-retry |
| Mitra gagal 3x beruntun | Circuit breaker: dilewati 60 detik |
| Mitra gagal tetapi pernah sukses | Data lama dipakai, header `X-Delight-Cache: stale` |
| DELIGHT (STB) mati | Sesi tidak bisa dicek: 503 `auth_unavailable` |
| Delight Connect (laptop) mati | Aplikasi menampilkan "Delight Connect tidak dapat dihubungi" |
| Lonjakan permintaan | 60 request/menit per IP, balasan 429 |
