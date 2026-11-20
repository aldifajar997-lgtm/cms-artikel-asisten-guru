# Microservice WhatsApp Gateway (100% Gratis & Mandiri)

Gateway ini digunakan untuk mengirimkan notifikasi otomatis WhatsApp dari Cloudflare Workers CMS Asisten Guru ke calon Mitra dan Seller saat:
1. Akun kemitraan disetujui (`seller_status = 'approved'`).
2. Produk digital disetujui dan diterbitkan (`status = 'published'`).
3. Permintaan revisi produk kurasi (`status = 'needs_revision'`).
4. Pendaftaran kemitraan ditolak (`seller_status = 'rejected'`).

---

## ⚡ Fitur Utama
- **100% Gratis**: Tidak menggunakan API berbayar (Twilio / Fonnte / WATI). Menggunakan library socket resmi open-source `@whiskeysockets/baileys`.
- **Multi-Device**: Tetap terhubung meskipun HP mati sebentar atau ganti WiFi.
- **Aman**: Dilindungi dengan Bearer Token API Key.
- **Fallback Otomatis**: Jika gateway ini tidak diaktifkan, CMS tetap menyediakan tombol **Buka Chat WhatsApp Web** dengan 1-klik yang langsung terisi pesan kustom.

---

## 🚀 Cara Menjalankan

### 1. Masuk ke direktori gateway
```bash
cd tools/wa-gateway
```

### 2. Pasang dependensi
```bash
npm install
```

### 3. Buat file `.env`
Salin file `.env.example` menjadi `.env`:
```bash
cp .env.example .env
```
Isi `API_SECRET` dengan string rahasia yang Anda inginkan (misal: `kunci-rahasia-wa-cms-2026`).

### 4. Jalankan Server
```bash
npm start
```

### 5. Tautkan WhatsApp
Terminal akan menampilkan **QR Code**.
1. Buka aplikasi **WhatsApp** di smartphone Anda.
2. Buka menu **Pengaturan / Titik Tiga > Perangkat Tertaut > Tautkan Perangkat**.
3. Scan QR Code yang muncul di terminal.
4. Terminal akan menampilkan pesan:
   ```
   ✅ WHATSAPP GATEWAY BERHASIL TERHUBUNG DENGAN NOMOR: 628xxxxxx
   🚀 Siap melayani pengiriman notifikasi di http://localhost:3001
   ```

---

## 🔗 Hubungkan ke Cloudflare Workers CMS

Di file `wrangler.jsonc` (atau `.dev.vars` / Cloudflare Secrets Dashboard):
```json
{
  "vars": {
    "WA_GATEWAY_URL": "http://ip-atau-domain-gateway-anda:3001/send",
    "WA_GATEWAY_KEY": "kunci-rahasia-wa-cms-2026"
  }
}
```

*Catatan: Sesi login akan disimpan di folder `auth_session/`. Anda tidak perlu scan QR ulang setiap kali server direstart.*
