# Dokumentasi Kontrak API & Integrasi Ekosistem — Asisten Guru CMS (`CMS3`)

> **Single Source of Truth:** Dokumen ini disinkronisasikan langsung dengan kode sumber produksi pada `src/index.ts`, `src/routes/*.ts`, `src/mcp/*.ts`, `worker-seo-asisten-guru/`, dan `worker-mitra-asisten-guru/` serta kontrak dua arah dengan **Asisten Guru Hub (`asisten-guru.id`)** *(Pembaruan terakhir: 2026-12-01)*.  
> Salinan identik dokumen ini dipelihara di `endpointdoc.md`, `docs/endpointdoc.md`, dan `panduan/endpointdoc.md`. Setiap penambahan atau perubahan rute **wajib** memperbarui ketiganya.

---

## 📖 Daftar Isi

- [0. Konvensi Global, Domain, Autentikasi & Batas Payload](#0-konvensi-global-domain-autentikasi--batas-payload)
- [1. Kontrak Integrasi Dua Arah: Hub (`asisten-guru.id`) ↔ CMS3](#1-kontrak-integrasi-dua-arah-hub-asisten-guruid--cms3)
  - [1.1 Inbound Publik & SSR (Hub → CMS3)](#11-inbound-publik--ssr-hub--cms3)
  - [1.2 Inbound Server-to-Server / S2S (Hub → CMS3)](#12-inbound-server-to-server--s2s-hub--cms3)
  - [1.3 Outbound S2S, SSO & Cron (CMS3 → Hub)](#13-outbound-s2s-sso--cron-cms3--hub)
- [2. Health Check & Status Layanan](#2-health-check--status-layanan)
- [3. Autentikasi, Sesi & SSO Hub (`/api/auth`)](#3-autentikasi-sesi--sso-hub-apiauth)
- [4. Profil Pengguna, Toko Seller, Appearance Studio & Kurasi Mitra (`/api/users`)](#4-profil-pengguna-toko-seller-appearance-studio--kurasi-mitra-apiusers)
- [5. Artikel Editorial, FTS5 & Revisi Zero-Downtime (`/api/posts`)](#5-artikel-editorial-fts5--revisi-zero-downtime-apiposts)
- [6. Taksonomi Kategori & Tag (`/api/categories`, `/api/tags`)](#6-taksonomi-kategori--tag-apicategories-apitags)
- [7. Katalog Produk Digital, S2S Hub & Kurasi Berkas (`/api/products`)](#7-katalog-produk-digital-s2s-hub--kurasi-berkas-apiproducts)
- [8. Ledger Pendapatan, Komisi, Penarikan Dana & Sengketa (`/api/earnings`)](#8-ledger-pendapatan-komisi-penarikan-dana--sengketa-apiearnings)
- [9. Penyimpanan & Penyajian Media (`/api/media`)](#9-penyimpanan--penyajian-media-apimedia)
- [10. Dashboard, Analitik Trafik Toko & Saran Tren (`/api/dashboard`, `/api/trends`)](#10-dashboard-analitik-trafik-toko--saran-tren-apidashboard-apitrends)
- [11. Pengaturan Situs & Template WhatsApp (`/api/settings`)](#11-pengaturan-situs--template-whatsapp-apisettings)
- [12. Mesin Dokumen Legal & Halaman Statis (`/api/legal`, `/tos`, `/privacy`)](#12-mesin-dokumen-legal--halaman-statis-apilegal-tos-privacy)
- [13. Sitemap XML Bertingkat & SEO (`/sitemap*.xml`, `/robots.txt`)](#13-sitemap-xml-bertingkat--seo-sitemapxml-robotstxt)
- [14. AI Agent Model Context Protocol (MCP) & OAuth 2.1 PKCE (`/mcp`, `/api/mcp-*`)](#14-ai-agent-model-context-protocol-mcp--oauth-21-pkce-mcp-apimcp-)
- [15. Arsitektur Routing Edge Reverse Proxy (`seo` & `mitra`)](#15-arsitektur-routing-edge-reverse-proxy-seo--mitra)

---

## 0. Konvensi Global, Domain, Autentikasi & Batas Payload

### A. Peta Domain & Origin Layanan
| Layanan / Portal | Domain Publik Resmi | Peran dalam Arsitektur |
| :--- | :--- | :--- |
| **Hub Utama (Publik & Pembeli)** | `https://asisten-guru.id` | SSR Blog (`/blog/*`), Katalog & Toko (`/toko/*`, `/:store_slug`), SSO terpusat, Dompet Digital, & Checkout Midtrans. |
| **Studio Penulis, Redaksi & Admin** | `https://seo.asisten-guru.id` | Portal Penulis Klub 85+, Panel Kurasi Redaksi/Admin, & Gateway MCP Penulis (`/mcp`). |
| **Portal Mitra Kreator & Seller** | `https://mitra.asisten-guru.id` | Portal Seller, *Store Appearance Studio*, Pencairan Dana, & Gateway MCP Seller (`/mcp`). |
| **Core Backend API Origin** | `https://cms.asisten-guru.my.id` | Origin internal Worker API (dipanggil langsung oleh server SSR/S2S Hub dan di-*masking* oleh Edge Proxy untuk browser). |

### B. Skema Autentikasi & Legenda Proteksi
| Ikon | Skema Proteksi | Header / Kredensial | Mekanisme Validasi |
| :--- | :--- | :--- | :--- |
| 🟢 **Publik** | Tanpa Login | — | Terbuka untuk publik (tetap dilindungi CORS ketat & *rate limiter*). |
| 🔴 **Login** | Sesi Pengguna CMS | `Authorization: Bearer <access_token>` | JWT HS256 berumur pendek + verifikasi real-time `token_version` & status aktif pengguna. |
| 🛡️ **Izin RBAC** | Login + Permission | `Authorization: Bearer <access_token>` | Memeriksa izin granular pada `role_permissions` atau peran redaksi/manajer terkait. |
| 👑 **Super Admin** | Login Super Admin | `Authorization: Bearer <access_token>` | Khusus akun dengan peran `super_admin`. |
| 🔐 **S2S (Hub)** | Server-to-Server Hub | `Authorization: Bearer <RS256_JWT \| S2S_SECRET>` | **Mode 1 (Transaksi/Unduh):** JWT RS256 yang ditandatangani kunci privat Hub dan diverifikasi dengan `HUB_PUBLIC_KEY`.<br/>**Mode 2 (Order/Review):** `S2S_INTERNAL_SECRET` (*timing-safe*) atau JWT RS256 Hub. |
| 🔑 **MCP Token** | Token Agen AI | `Authorization: Bearer ag_<scope>_*` | Kunci API SHA-256 atau token hasil OAuth 2.1 PKCE (`ag_writer_*`, `ag_seller_*`, `ag_admin_*`). **Super Admin diblokir mutlak dari MCP.** |

### C. Batas Ukuran Payload Bertingkat (Anti-DoS)
Middleware global membatasi ukuran *request body* sebelum diproses di memori:
- `POST /api/products/upload-file`: **Maks 55 MB** (toleransi berkas produk 50 MB + header *multipart*).
- `/mcp` & `/mcp/*`: **Maks 16 MB**.
- `POST /api/media`: **Maks 10 MB**.
- `/api/users/me/avatar`, `/cover`, `/sample-photos`, `/appearance*`: **Maks 5 MB**.
- Seluruh endpoint `/api/*` lainnya (JSON/teks): **Maks 2 MB** (`413 Payload Too Large` jika melebihi batas).

### D. Standar Sanitasi Error & Keamanan CORS
- **Zero Technical Error Leakage:** Seluruh respons gagal disaring melalui `errorHandler` menggunakan bahasa Indonesia yang ramah pengguna (`{ "error": "...", "message": "..." }`). Detail teknis database/infrastruktur tidak pernah dikirim ke klien.
- **CORS Strict Whitelist (Tanpa Wildcard `*`):** Hanya mengizinkan origin resmi `https://asisten-guru.id`, `https://seo.asisten-guru.id`, `https://mitra.asisten-guru.id`, origin internal `*.asisten-guru.my.id`, serta `localhost`/`127.0.0.1` saat pengembangan lokal (ditambah domain resmi `claude.ai` & `chatgpt.com`/`openai.com` khusus pada jalur `/mcp` & OAuth PKCE).

---

## 1. Kontrak Integrasi Dua Arah: Hub (`asisten-guru.id`) ↔ CMS3

Bagian ini merangkum seluruh titik temu (*interface contracts*) antara repositori **Frontend/Transaction Hub (`asisten-guru.id`)** dan **CMS3** untuk memudahkan pengembangan lintas tim.

### 1.1 Inbound Publik & SSR (Hub → CMS3)
Digunakan oleh Cloudflare Pages Functions SSR di Hub (`functions/blog/[[path]].js`, `functions/toko/[[path]].js`, `functions/[slug].js`, `functions/index.js`, dan `functions/sitemap.xml.js`):

| Kebutuhan di Hub | Endpoint CMS3 yang Dipanggil | Perilaku Kontrak, Cache & Penanganan Redirect |
| :--- | :--- | :--- |
| **Beranda & Indeks Blog (`/blog`)** | `GET /api/posts`<br/>`GET /api/categories?type=article`<br/>`GET /api/tags` | Cache KV & HTTP `max-age=180, swr=300`. Mendukung pencarian FTS5 `?q=`, filter `?category_id=`, `?author_id=`, `?tag=<slug>`, urutan `?sort=newest\|popular`, serta paginasi kursor `?cursor=` (`next_cursor`) maupun `?limit=&offset=`. Skor internal SEO tidak diekspos ke publik. |
| **Detail Artikel (`/blog/:slug`)** | `GET /api/posts/:slug`<br/>`POST /api/posts/:slug/view` | Memuat HTML bersih `content`, metadata SEO/GEO (`meta_title`, `meta_description`, `focus_keyword`, array `secondary_keywords`, `word_count`), penulis, kategori, dan array `tags`. **Redirect 301:** Jika slug lama ditemukan di `slug_history`, mengembalikan `200 { "is_redirect": true, "new_slug": "..." }` agar SSR Hub melempar `301 Moved Permanently`. |
| **Pratinjau Draf Artikel (`/blog/preview/*`)** | `GET /api/posts/preview/:identifier?token=...` | Membaca draf artikel pra-terbit maupun draf pembaruan pasca-terbit (`post_revisions`) menggunakan JWT preview berumur 15 menit. Wajib dirender `noindex` tanpa cache. |
| **Katalog Marketplace (`/toko`)** | `GET /api/products/public`<br/>`GET /api/categories?type=product` | Hanya mengembalikan produk `published` milik seller aktif & `approved`. Query `?seller_id=` menerima **UUID akun maupun `store_slug`**. Seluruh URL media (`cover_image_url`, `detail_image_1..3_url`, `seller_avatar_url`, `seller_cover_url`) sudah berupa **URL absolut**. |
| **Detail Produk (`/toko/produk/:slug`)** | `GET /api/products/public/:slug`<br/>`GET /api/products/public/:slug/reviews` | Detail produk menggunakan header **`Cache-Control: no-store`** agar harga selalu *real-time*. Bila slug berubah, mengembalikan `200 { "is_redirect": true, "new_slug": "..." }`. Ulasan mengembalikan maks 50 item terbaru (`user_id` = ID akun Hub untuk diperkaya namanya oleh Hub). |
| **Etalase Toko Kreator (`/:store_slug` & `/toko/penjual/:id`)** | `GET /api/users/store/:slug`<br/>`GET /api/users/author/:id`<br/>`GET /api/products/public?seller_id=:slugOrId` | Kedua endpoint profil menerima **baik `store_slug` maupun `id` pengguna**. Mengembalikan profil publik, statistik agregat (`total_products`, `total_sales`, `total_reviews`, `average_rating`), serta objek penuh `store_appearance` (termasuk `featuredProduct.productDetails` yang telah divalidasi). **Seluruh URL gambar (`avatar_url`, `cover_url`, `store_appearance.background.imageUrl`, `productDetails.cover_url`) sudah absolut.** |
| **Telemetri Trafik & Intensi Beli** | `POST /api/products/public/track-event` | Mencatat `store_view`, `product_view`, atau `checkout_intent` beserta atribusi UTM/referrer & tipe perangkat ke `DB_ANALYTICS.store_daily_analytics`. Menerima salah satu dari `seller_id`, `store_slug`, `product_id`, atau `product_slug`. |
| **Kebijakan Komisi & Biaya Layanan** | `GET /api/earnings/policy` | Mengembalikan skema komisi aktif, batas harga minimum produk, serta parameter transparansi biaya payment gateway Midtrans (`midtrans_qris_rate_bps`, `midtrans_va_fee`, `midtrans_fee_payer`). |
| **Federasi Sitemap XML** | `GET /sitemap.xml` & `/sitemap-*.xml` | Digabungkan oleh `functions/sitemap.xml.js` dan di-proxy oleh `functions/[slug].js` di Hub dengan penulisan ulang domain kanonikal ke `https://asisten-guru.id`. |

---

### 1.2 Inbound Server-to-Server / S2S (Hub → CMS3)
Seluruh komunikasi transaksi finansial, pengunduhan berkas privat R2, ulasan pembeli, dan siklus pesanan dari backend Hub ke CMS3 dilakukan secara *server-to-server*:

#### A. Alur Checkout, Pencatatan Penjualan & Unduhan Berkas (JWT Asimetris `RS256`)
Backend Hub menandatangani JWT berumur pendek menggunakan kunci privat RSA Hub (`private_pkcs8.pem`), dan CMS3 memverifikasinya secara satu arah menggunakan `HUB_PUBLIC_KEY`:

1. **Kunci Harga Saat Checkout — `GET /api/products/internal/:id/price`**
   - **Klaim JWT Wajib:** `{ "type": "price_check", "product_id": "<sama_dengan_:id>", "account_id"?: "<buyer_hub_id>", "exp": <unix_ts> }`.
   - **Validasi:** Memastikan produk `published`, akun seller aktif & `approved`, serta memblokir *self-purchase* (`account_id` tidak boleh milik pembuat produk).
   - **Response `200 OK`:**
     ```json
     {
       "success": true,
       "price": 35000,
       "title": "Modul Ajar Kurikulum Merdeka",
       "price_lock_token": "uuid-v4",
       "price_lock_expires_in_seconds": 604800
     }
     ```
   - `price_lock_token` disimpan di KV selama **7 hari (604.800 detik)** agar tahan terhadap keterlambatan antrean *webhook* pembayaran.

2. **Pencatatan Penjualan Lunas — `POST /api/products/internal/:id/sale`**
   - **Klaim JWT Wajib:**
     ```json
     {
       "type": "sale_trigger",
       "product_id": "<sama_dengan_:id>",
       "hub_transaction_id": "ORD-...",
       "buyer_hub_id": "uuid-pembeli",
       "gross_amount": 35000,
       "price_lock_token": "uuid-dari-step-1",
       "paid_at": "2026-12-01T12:00:00.000Z",
       "payment_method": "qris",
       "exp": 1796126460
     }
     ```
   - **Jaminan Integritas & Idempotensi:**
     - Idempoten penuh berdasarkan `hub_transaction_id` (KV TTL 72 jam + `UNIQUE` constraint di `DB_TRANSACTIONS.sale_transactions`); pengiriman ulang mengembalikan `200 OK`.
     - `gross_amount` wajib persis sama dengan nilai di `price_lock_token` (dengan *fallback* cerdas ke harga produk saat ini atau `product_price_history` pada timestamp `paid_at` apabila kunci KV telah ter-evict).
     - Menghitung komisi bersih (`seller_net_amount`) berdasarkan `seller_fee_overrides` aktif atau `admin_fee_config`, mengunci *snapshot* berkas `purchased_file_r2_key`, dan menetapkan masa tunggu kliring (*escrow holding period*) **`paid_at + 5 hari kalender`** (mengakomodasi garansi komplain 3 hari kerja melewati akhir pekan).

3. **Streaming Unduhan Berkas Produk — `POST /api/products/internal/:id/download`**
   - **Klaim JWT Wajib:** `{ "type": "download_request", "product_id": "<sama_dengan_:id>", "user_id": "<buyer_hub_id>", "exp": <unix_ts_60s> }`.
   - **Proteksi Hak Pembeli:** Jika seller sedang merevisi/mengarsipkan produk, CMS3 tetap menyajikan berkas sah yang dibeli pembeli berdasarkan *snapshot* `purchased_file_r2_key` pada `sale_transactions`.
   - **Response `200 OK`:** *Binary stream* langsung dari R2 lengkap dengan `Content-Type`, `Content-Length`, `ETag`, dan `Content-Disposition: attachment; filename="..."` untuk di-*pipe* oleh Hub ke browser pembeli tanpa mengekspos URL bucket R2.

#### B. Ulasan Pembeli, Penyelesaian Pesanan & Tiket Komplain (`S2S Bearer`)
Menggunakan header `Authorization: Bearer <S2S_INTERNAL_SECRET>` (atau JWT RS256 Hub yang valid melalui `verifyInternalS2S`):

| Endpoint CMS3 | Method | Payload Utama | Dampak pada Data & Saldo Seller di CMS3 |
| :--- | :---: | :--- | :--- |
| `/api/products/internal-reviews` | `POST` | `{ productId, accountId, rating (1-5), comment? }` | Upsert ulasan pembeli terverifikasi (maks 500 karakter, anti-*self-review*), hitung ulang `average_rating` & `total_reviews` secara atomik, dan invalidasi cache KV produk. |
| `/api/products/internal-reviews/my` | `GET` | Query: `?productId=&accountId=` | Mengambil ulasan milik satu akun pembeli pada suatu produk (`{ success: true, review }`). |
| `/api/products/internal/order/complete` | `POST` | `{ hub_transaction_id, buyer_hub_id? }` | Dipanggil saat pembeli menekan **"Pesanan Selesai"** di Hub. Mengubah `hold_until = datetime('now')` sehingga dana langsung berpindah dari *Saldo Tertahan* ke **Saldo Aktif** seller seketika (idempoten). |
| `/api/products/internal/order/complaint` | `POST` | `{ hub_transaction_id, buyer_hub_id, category, reason, evidence_urls? }` | Membuka tiket `order_complaints` (`corrupt_file`, `broken_link`, `content_mismatch`, `other`) dalam batas 5 hari kalender sejak `paid_at`, mengubah `dispute_status = 'complained'`, dan otomatis melepas transaksi dari antrean penarikan (`withdrawal_requests`) yang masih `pending` agar tidak ikut ditransfer. |
| `/api/products/internal/order/complaint/resolve` | `POST` | `{ hub_transaction_id, action: 'refund' \| 'release', admin_notes? }` | Sinkronisasi putusan sengketa dari sisi Hub Admin: `refund` membatalkan transaksi seller (`status = 'refunded'`) & mengurangi `sales_count`; `release` menutup komplain & mencairkan dana ke Saldo Aktif seller. |
| `/api/products/internal/order/:hub_transaction_id/complaint` | `GET` | Path param `:hub_transaction_id` | Mengambil detail komplain beserta `seller_response`, `seller_replacement_url`, dan nama toko seller untuk ditampilkan ke pembeli di Hub. |

---

### 1.3 Outbound S2S, SSO & Cron (CMS3 → Hub)
Daftar endpoint pada **Hub (`https://asisten-guru.id`)** yang dipanggil secara aktif oleh backend atau penjadwal Cron CMS3:

| Pemicu di CMS3 | Endpoint Tujuan di Hub (`asisten-guru.id`) | Autentikasi | Tujuan Integrasi |
| :--- | :--- | :--- | :--- |
| **Login SSO Penulis / Mitra & OAuth 2.1 MCP** | `GET /?sso_login=1&app_id=...` *(Redirect)*<br/>`POST /api/sso/exchange` | PKCE `code_verifier` (`S256`) | Menukar *authorization code* sekali pakai menjadi token identitas JWT RS256 Hub (`app_id`: `seo-60936` untuk Studio Penulis, `mitra-asisten-guru` untuk Portal Mitra). |
| **Validasi Ketersediaan Vanity Slug Toko** | `GET /api/applications` | Publik (KV Cache 5 menit) | Mencegah seller mengklaim slug toko yang bertabrakan dengan path aplikasi resmi ekosistem Asisten Guru (`cache:hub:app_paths`). |
| **Seller Menjawab Komplain Pembeli** (`PUT /api/earnings/complaints/:id/respond`) | `POST /api/marketplace/order/complaint/seller-response` | `Bearer <S2S_INTERNAL_SECRET>` | Mengirimkan klarifikasi & `seller_replacement_url` ke Hub serta memperpanjang masa unduh pembeli (+3 hari). |
| **Super Admin Memutus Komplain di CMS** (`PUT /api/earnings/admin/complaints/:id/resolve`) | `POST /api/marketplace/order/complaint/resolve` | `Bearer <S2S_INTERNAL_SECRET>` | Jika `action: 'refund'`, mengkreditkan dana kembali ke Saldo Dompet pembeli di Hub secara sinkron sebelum transaksi seller di CMS ditandai `refunded`. Jika `release`, memulihkan hak unduh pembeli. |
| **Cron Terjadwal Setiap 15 Menit** (`*/15 * * * *`) | `POST /api/payment/sync-queue`<br/>`POST /api/cron/reconcile-wallet?skip_sync_queue=1` | `Bearer <S2S_INTERNAL_SECRET>` | Memicu pengiriman ulang tugas S2S yang sempat tertunda di antrean Hub serta menjalankan rekonsiliasi berkala dompet digital Hub. |

---

## 2. Health Check & Status Layanan

| Endpoint | Method | Proteksi | Rate Limit | Keterangan & Respons |
| :--- | :---: | :--- | :---: | :--- |
| `/` | `GET` / `ALL` | 🟢 Publik / 🔑 MCP | 60/menit | Jika dipanggil biasa (`GET`), mengembalikan status JSON gateway (`{ status: "ok", service: "Asisten Guru MCP Gateway", portal, mcp_endpoint, openapi_spec }`). Jika membawa header/payload MCP atau JSON-RPC, diteruskan ke handler MCP. |
| `/api/health` | `GET` | 🟢 Publik | — | Memeriksa konektivitas database utama (`SELECT 1`). Mengembalikan `200 { "status": "ok", "db": "ok" }` atau `503 { "status": "degraded", "db": "error" }`. |

---

## 3. Autentikasi, Sesi & SSO Hub (`/api/auth`)

| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/auth/login` | `POST` | 🟢 Publik | 5/menit | Autentikasi email + password (+ verifikasi Cloudflare Turnstile). Mengembalikan `access_token` (Bearer) dan menyetel `refresh_token` pada cookie `HttpOnly`. Dilindungi anti-*timing attack*. |
| `/api/auth/refresh` | `POST` | 🟢 Publik | 5/menit | Menukar cookie `refresh_token` aktif menjadi `access_token` baru dengan mekanisme *refresh token rotation*. |
| `/api/auth/logout` | `POST` | 🔴 Login | 10/menit | Mencabut sesi aktif serta menghapus `refresh_token` di database dan cookie browser. |
| `/api/auth/forgot-password` | `POST` | 🟢 Publik | 3/jam | Mengirimkan tautan pemulihan kata sandi melalui email (Brevo). Respons seragam untuk mencegah enumerasi akun. |
| `/api/auth/reset-password` | `POST` | 🟢 Publik | 5/jam | Mengatur kata sandi baru menggunakan token reset berumur terbatas dan mencabut sesi lama. |
| `/api/auth/sso/hub/init` | `GET` | 🟢 Publik | 10/menit | Memulai alur SSO ke Hub Utama dengan state CSRF atomik & PKCE. Mendukung `?app_id=seo-60936` (Studio Penulis) atau default `mitra-asisten-guru` (Portal Mitra). |
| `/api/auth/sso/hub/callback` | `POST` | 🟢 Publik | 10/menit | Memvalidasi token/kode SSO Hub sekali pakai (RS256), melakukan *upsert* akun lokal (menautkan `hub_account_id`), dan menerbitkan sesi login CMS. |
| `/api/auth/terms/seller` | `GET` | 🟢 Publik | 60/menit | Mengambil naskah aktif Syarat & Ketentuan serta Kebijakan Privasi Mitra Seller (KV Cache / D1). |
| `/api/auth/terms/writer` | `GET` | 🟢 Publik | 60/menit | Mengambil naskah aktif Syarat & Ketentuan Penulis Konten (KV Cache / D1). |

---

## 4. Profil Pengguna, Toko Seller, Appearance Studio & Kurasi Mitra (`/api/users`)

### 4.1 Rute Publik Profil, Etalase Toko & Cek Slug
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/users/author/:id` | `GET` | 🟢 Publik | — *(KV Cache 5m)* | Profil publik penulis/seller aktif (menerima **ID pengguna atau `store_slug`**). Mengembalikan profil aman (tanpa email/nomor telepon), jumlah artikel/produk/penjualan/ulasan, `store_appearance`, serta `avatar_url` & `cover_url` absolut. |
| `/api/users/store/:slug` | `GET` | 🟢 Publik | — *(KV Cache 5m)* | Profil publik etalase toko mitra (menerima **`store_slug` dengan fallback ID pengguna**). Menyertakan statistik toko, `store_appearance` lengkap, dan detail produk unggulan (`featuredProduct.productDetails`). |
| `/api/users/check-slug` | `GET` | 🟢 Publik *(Bearer opsional)* | 100/menit | Mengecek ketersediaan *Vanity URL* toko (`?slug=...`) secara real-time: memvalidasi format karakter, *reserved words*, potensi konflik rute aplikasi Hub (`/api/applications`), dan keunikan di tabel `users`. |

### 4.2 Profil Pribadi, Onboarding Seller & Store Appearance Studio (Anti-IDOR — `user.id` dari Token)
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/users/me` | `GET` | 🔴 Login | 500/menit | Mengambil data profil lengkap pengguna yang sedang login, termasuk status penulis/seller, rekening pencairan, target kepenulisan, `store_slug`, dan media sosial. |
| `/api/users/me` | `PUT` | 🔴 Login | 10/menit | Memperbarui profil pribadi & toko (whitelist field). Penguncian `store_slug` bersifat **permanen 1x seumur hidup** khusus seller berstatus `approved`. |
| `/api/users/me/password` | `PUT` | 🔴 Login | 5/jam | Mengganti kata sandi (wajib verifikasi kata sandi lama) dan menaikkan `token_version` untuk mengakhiri sesi di perangkat lain seketika. (Tidak berlaku bagi Super Admin env). |
| `/api/users/me/avatar` | `POST` | 🔴 Login | 5/menit | Unggah foto profil (`multipart/form-data`, field `avatar`, maks 2 MB, JPG/PNG/WEBP tervalidasi *magic bytes*). File lama otomatis dibersihkan. |
| `/api/users/me/cover` | `POST` | 🔴 Login | 5/menit | Unggah sampul profil/toko (`multipart/form-data`, field `cover`, maks 3 MB, JPG/PNG/WEBP). Mengembalikan `{ cover_url }` relatif (`/api/media/covers/...`). |
| `/api/users/me/sample-photos` | `POST` | 🔴 Login | 30/menit | Unggah foto sampel karya produk untuk persyaratan kurasi pendaftaran seller (`sample-products/...`, JPG/PNG/WEBP). |
| `/api/users/me/sample-photos/:fileName` | `DELETE` | 🔴 Login | 20/menit | Menghapus berkas foto sampel produk milik sendiri dari R2 dan `DB_MEDIA`. |
| `/api/users/me/register-seller` | `POST` | 🔴 Login | 5/menit | Mengajukan pendaftaran kemitraan seller baru (data diri, verifikasi usia ≥ 18 tahun, nomor WhatsApp, nama/deskripsi toko, kategori utama resmi, maks 5 foto sampel milik sendiri, data bank, serta persetujuan S&K dan Privasi). Mengubah `seller_status = 'pending'`. |
| `/api/users/me/appearance` | `GET` | 🔴 Login | 120/menit | Mengambil konfigurasi desain etalase *Store Appearance Studio* milik seller (dengan penggabungan nilai default aman). |
| `/api/users/me/appearance` | `PUT` | 🔴 Login (Seller `approved`) | 30/menit | Menyimpan konfigurasi *Store Appearance Studio* (tema preset, latar belakang, kontras/glassmorphism, tipografi Google Fonts, urutan seksi modular, produk unggulan milik sendiri, video teaser, & FAQ). Membersihkan wallpaper lama yang tak terpakai dan menginvalidasi cache toko. |
| `/api/users/me/appearance/background` | `POST` | 🔴 Login (Seller `approved`) | 15/menit | Mengunggah gambar wallpaper kustom etalase toko (`multipart`, field `background` / `file`, maks 3 MB, JPG/PNG/WEBP) ke `store-backgrounds/...` dan langsung menyinkronkan `store_appearance`. |
| `/api/users/me/appearance/background` | `DELETE` | 🔴 Login (Seller `approved`) | 20/menit | Menghapus wallpaper kustom toko dari R2 & `DB_MEDIA` dan mengembalikan latar belakang ke warna dasar aman. |

### 4.3 Onboarding & Kurasi Penulis Konten
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/users/writer/onboarding` | `POST` | 🔴 Login | 5 / 5 menit | Pengajuan kurasi penulis baru (nama, WhatsApp, bio, niche utama, URL portofolio/sampel tulisan, pengalaman, motivasi, & persetujuan S&K). Mengubah `writer_status = 'pending'`. |
| `/api/users/writer/status` | `GET` | 🔴 Login | — | Memeriksa status kurasi penulis secara real-time (`none`, `pending`, `approved`, `rejected`) beserta catatan evaluasi redaksi. |
| `/api/users/writers/pending` | `GET` | 🛡️ Editor / Admin / Super Admin | 60/menit | Daftar antrean calon penulis berstatus `pending` (terpaginasi). |
| `/api/users/writers` | `GET` | 🛡️ Editor / Admin / Super Admin | 60/menit | Daftar seluruh pendaftar penulis dengan filter `?status=all\|pending\|approved\|rejected` dan pencarian `?search=`. |
| `/api/users/writers/:id/approve` | `PUT` | 🛡️ Editor / Admin / Super Admin | 30/menit | Menyetujui calon penulis, menetapkan `writer_status = 'approved'`, dan menyematkan peran `role-writer` secara atomik. |
| `/api/users/writers/:id/reject` | `PUT` | 🛡️ Editor / Admin / Super Admin | 30/menit | Menolak pengajuan penulis dengan alasan evaluasi wajib dan mencabut `role-writer`. |

### 4.4 Manajemen Pengguna, Kurasi Seller & MCP Blacklist (Administratif)
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/users` | `GET` | 👑 Super Admin | 500/menit | Daftar seluruh pengguna beserta peran dan status aksesnya (paginasi `limit` ≤ 100 & `offset`). |
| `/api/users` | `POST` | 👑 Super Admin | 10/menit | Mengundang pengguna baru atau mengirim ulang email undangan setup password (berlaku 24 jam). |
| `/api/users/roles/list` | `GET` | 👑 Super Admin | 500/menit | Mengambil daftar role sistem yang tersedia (selain `Super Admin`). |
| `/api/users/:id/role` | `PUT` | 👑 Super Admin | 30/menit | Mengatur satu atau beberapa peran pengguna (`role_id` / `role_ids`; peran Super Admin tidak dapat diberikan). |
| `/api/users/:id/status` | `PUT` | 👑 Super Admin | 30/menit | Mengaktifkan atau menonaktifkan akun pengguna. Jika dinonaktifkan, seluruh sesi login aktif dicabut. |
| `/api/users/:id/reset-password` | `PUT` | 👑 Super Admin | 30/menit | Mereset paksa kata sandi pengguna dan mencabut seluruh sesi aktifnya. |
| `/api/users/:id/mcp-blacklist` | `PUT` | 👑 Super Admin | 30/menit | Memasukkan/memulihkan pengguna dari **Daftar Hitam MCP** (`{ blacklisted: boolean, reason?: string }`). Saat diblokir, menandai seluruh akun ber-email/`hub_account_id` sama, menghapus paksa semua `api_keys` & `mcp_oauth_sessions`, dan mencatat ke `admin_audit_logs`. |
| `/api/users/:id` | `DELETE` | 👑 Super Admin | 30/menit | Menghapus akun pengguna secara permanen beserta pembersihan berkas avatar dan foto sampul di R2. |
| `/api/users/sellers/pending` | `GET` | 👑 Super Admin | 60/menit | Mengambil daftar calon mitra seller yang menunggu verifikasi (`seller_status = 'pending'`). |
| `/api/users/sellers` | `GET` | 👑 Super Admin | 60/menit | Mengambil seluruh mitra seller dengan filter `?status=pending\|approved\|rejected\|suspended` dan pencarian. |
| `/api/users/sellers/:id/approve` | `PUT` | 👑 Super Admin | 30/menit | Menyetujui pendaftaran mitra seller (`approved`), memberikan peran `Seller`, memicu pengiriman WhatsApp otomatis di latar belakang, dan mengembalikan objek `wa_notification` (mendukung `custom_message`). |
| `/api/users/sellers/:id/reject` | `PUT` | 👑 Super Admin | 30/menit | Menolak pendaftaran mitra seller (`{ reason, custom_message? }`) disertai pengiriman notifikasi WhatsApp. |
| `/api/users/sellers/:id/suspend` | `PUT` | 👑 Super Admin | 30/menit | Membekukan kemitraan seller (`suspended`), mencabut sesi login, dan mengarsipkan seluruh produknya dari katalog publik. |

---

## 5. Artikel Editorial, FTS5 & Revisi Zero-Downtime (`/api/posts`)

### 5.1 Rute Publik & Pratinjau Artikel
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/posts` | `GET` | 🟢 Publik | — *(KV Cache 3m)* | Daftar artikel `published`. Query: `q` (FTS5 `posts_search`), `category_id` (termasuk sub-kategori), `author_id`, `tag` (slug tag), `sort` (`newest`/`popular`), `cursor` (keyset pagination), `limit` (≤ 50), `offset`. |
| `/api/posts/:slug` | `GET` | 🟢 Publik | — *(KV Cache 1j)* | Detail lengkap artikel `published` beserta array `tags`. Jika slug lama telah diganti, mengembalikan `200 { "is_redirect": true, "new_slug": "..." }`. |
| `/api/posts/:slug/view` | `POST` | 🟢 Publik | 1/menit per slug per IP | Menambah penghitung pembaca (`view_count`) artikel terbit. |
| `/api/posts/preview/:identifier` | `GET` | 🟢 Publik + Token | 100/menit | Pratinjau artikel draf maupun draf revisi pasca-terbit menggunakan `?token=<preview_jwt>` (berlaku 15 menit). |

### 5.2 Manajemen Editorial & Alur Revisi Pasca-Terbit (`post_revisions`)
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/posts/admin/stats` | `GET` | 🛡️ `view_dashboard` | — | Statistik artikel, total kata, rata-rata skor SEO & GEO, serta jumlah antrean kurasi & revisi (`pending_revision_count`, `requested_revision_count`). |
| `/api/posts/admin/preview-token/:id` | `GET` | 🛡️ `edit_post` | — | Menerbitkan JWT pratinjau berumur 15 menit (mendukung `?revision=1` untuk pratinjau draf `post_revisions`). |
| `/api/posts/admin/all` | `GET` | 🛡️ `view_dashboard` | — | Daftar artikel di dashboard lengkap dengan metadata revisi aktif (`active_revision_*`). Filter `?status=all\|draft\|pending_review\|revision\|published\|has_revision`. |
| `/api/posts/admin/:id` | `GET` | 🛡️ `edit_post` | — | Detail artikel untuk editor beserta `tags`, objek `active_revision`, dan 5 `revision_history` terakhir. |
| `/api/posts` | `POST` | 🛡️ `create_post` | 30/menit | Membuat artikel baru (sanitasi XSS DOMPurify & validasi tautan eksternal). Penulis non-editor tidak dapat langsung menerbitkan status `published`. |
| `/api/posts/:id` | `PUT` | 🛡️ `edit_post` | 30/menit | Menyunting artikel (hanya pemilik kecuali staf redaksi/Super Admin). Dilengkapi *Optimistic Concurrency Control* (`version`), pencatatan 301 `slug_history`, dan invalidasi cache KV. |
| `/api/posts/:id/revision` | `GET` | 🛡️ `edit_post` | — | Mengambil draf revisi pasca-terbit aktif beserta 5 riwayat terakhir (Anti-IDOR; draf pribadi penulis yang belum diajukan tidak diekspos ke editor lain). |
| `/api/posts/:id/revision` | `PUT` | 🛡️ `edit_post` | 30/menit | Membuat, menyimpan, atau mengajukan (`status: 'draft' \| 'pending_review'`) pembaruan pada artikel `published` secara *zero-downtime* tanpa menurunkan tayangan publik. Dilengkapi OCC `version`. |
| `/api/posts/:id/revision/withdraw` | `POST` | 🛡️ `edit_post` | 30/menit | Penulis menarik pengajuan revisi kembali ke draf (`action: 'to_draft'`) atau membuang draf pembaruan mandiri (`action: 'discard'`; ditolak bila revisi diminta oleh Redaksi). |
| `/api/posts/:id/revision/request` | `POST` | 🛡️ Editor / Admin / Super Admin | 30/menit | Redaksi mengirim permintaan pembaruan artikel terbit ke penulis (`{ editor_notes }`) tanpa menurunkan artikel live dari publik. |
| `/api/posts/:id/revision/approve` | `POST` | 🛡️ Editor / Admin / Super Admin | 30/menit | Menyetujui dan menggabungkan (*merge*) draf pembaruan secara atomik ke artikel live, mempertahankan `published_at`, mencatat 301 `slug_history` jika slug berubah, membersihkan media orphan, dan menginvalidasi cache KV. |
| `/api/posts/:id/revision/reject` | `POST` | 🛡️ Editor / Admin / Super Admin | 30/menit | Menolak usulan pembaruan (`{ editor_notes? }`); artikel live tetap utuh dan media khusus draf yang ditolak dibersihkan. |
| `/api/posts/:id/unpublish-revision` | `POST` | 🛡️ Editor / Admin / Super Admin | 20/menit | **Tindakan Darurat:** Menarik artikel `published` kembali ke status `revision` disertai catatan wajib (`{ curation_notes }`) dan menghapus cache publik seketika. |
| `/api/posts/:id` | `DELETE` | 🛡️ `delete_post` | 30/menit | Menghapus artikel beserta relasi tag, draf revisi, dan berkas media yatim (*orphan*) terkait. |

---

## 6. Taksonomi Kategori & Tag (`/api/categories`, `/api/tags`)

| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/categories` | `GET` | 🟢 Publik | — *(KV Cache)* | Daftar kategori beserta `article_count` (`DB_POSTS`) dan `product_count` (`DB_PRODUCTS`). Mendukung filter `?type=article\|product`. |
| `/api/categories` | `POST` | 🛡️ `manage_taxonomy` | 30/menit | Membuat kategori baru (`article` mendukung hierarki `parent_id`, `product` bersifat datar). |
| `/api/categories/:id` | `PUT` | 🛡️ `manage_taxonomy` | 30/menit | Memperbarui kategori (tipe kategori dikunci apabila sudah memiliki artikel/produk terkait). |
| `/api/categories/:id` | `DELETE` | 🛡️ `manage_taxonomy` | 30/menit | Menghapus kategori, melepaskan `category_id` pada konten terkait menjadi `NULL`, dan menginvalidasi cache. |
| `/api/tags` | `GET` | 🟢 Publik | — | Daftar tag artikel di `DB_POSTS` (mendukung pencarian & paginasi). |
| `/api/tags/:slug` | `GET` | 🟢 Publik | — | Mengambil detail satu tag berdasarkan `slug`. |
| `/api/tags` | `POST` | 🛡️ `manage_taxonomy` | 30/menit | Membuat tag artikel baru. |
| `/api/tags/:id` | `PUT` | 🛡️ `manage_taxonomy` | 30/menit | Memperbarui nama/slug tag. |
| `/api/tags/:id` | `DELETE` | 🛡️ `manage_taxonomy` | 30/menit | Menghapus tag beserta relasinya di `post_tags`. |

---

## 7. Katalog Produk Digital, S2S Hub & Kurasi Berkas (`/api/products`)

### 7.1 Rute Publik, Pratinjau & Telemetri Produk
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/products/public` | `GET` | 🟢 Publik | — *(KV Cache 3m)* | Katalog produk `published` dari seller aktif & `approved`. Query: `search` (≤ 40 kar), `category_id`, `category_slug`, `seller_id` (UUID atau `store_slug`), `limit` (≤ 50), `offset`. Seluruh URL gambar & info seller dikembalikan absolut. |
| `/api/products/public/:slug` | `GET` | 🟢 Publik | — *(`no-store`)* | Detail produk real-time tanpa cache agar harga selalu mutakhir. Jika slug lama dicari, mengembalikan `200 { "is_redirect": true, "new_slug": "..." }`. |
| `/api/products/public/:slug/view` | `POST` | 🟢 Publik | 1/menit per slug | Menambah `view_count` produk `published`. |
| `/api/products/public/:slug/reviews` | `GET` | 🟢 Publik | — *(KV Cache 3m)* | Mengambil maksimal 50 ulasan pembeli terbaru (`{ success: true, reviews }`). |
| `/api/products/public/track-event` | `POST` | 🟢 Publik | 60/menit per IP | Mencatat telemetri `store_view`, `product_view`, atau `checkout_intent` ke `DB_ANALYTICS` (menerima `seller_id`, `store_slug`, `product_id`, atau `product_slug` + parameter UTM/referrer). |
| `/api/products/preview/:identifier` | `GET` | 🟢 Publik + Token | 100/menit | Pratinjau draf produk (`id` atau `slug`) menggunakan `?token=<product_preview_jwt>` (berlaku 15 menit, `no-store`). |

### 7.2 Rute Internal Server-to-Server (Hub → CMS3)
*(Detail payload dan alur kerja diuraikan pada [Bagian 1.2](#12-inbound-server-to-server--s2s-hub--cms3))*

| Endpoint | Method | Proteksi | Rate Limit | Keterangan Singkat |
| :--- | :---: | :--- | :---: | :--- |
| `/api/products/internal/:id/price` | `GET` | 🔐 S2S RS256 (`price_check`) | 500/menit | Cek harga real-time, blokir *self-purchase*, & terbitkan `price_lock_token` (TTL 7 hari). |
| `/api/products/internal/:id/sale` | `POST` | 🔐 S2S RS256 (`sale_trigger`) | 500/menit | Catat penjualan ke ledger secara idempoten, kunci `purchased_file_r2_key`, & set *holding period* 5 hari kalender. |
| `/api/products/internal/:id/download` | `POST` | 🔐 S2S RS256 (`download_request`) | 5000/menit | Streaming biner berkas produk dari R2 dengan fallback *snapshot* `purchased_file_r2_key` bagi pembeli sah. |
| `/api/products/internal-reviews` | `POST` | 🔐 S2S Bearer | 500/menit | Simpan/perbarui ulasan pembeli terverifikasi & hitung ulang agregat rating produk secara atomik. |
| `/api/products/internal-reviews/my` | `GET` | 🔐 S2S Bearer | 500/menit | Ambil ulasan milik satu `accountId` pada `productId` tertentu. |
| `/api/products/internal/order/complete` | `POST` | 🔐 S2S Bearer | 200/menit | Konfirmasi pesanan selesai oleh pembeli; rilis saldo tertahan ke Saldo Aktif seller seketika. |
| `/api/products/internal/order/complaint` | `POST` | 🔐 S2S Bearer | 100/menit | Buat tiket komplain pembeli (maks 5 hari kalender sejak bayar) & bekukan pencairan dana transaksi. |
| `/api/products/internal/order/complaint/resolve` | `POST` | 🔐 S2S Bearer | 100/menit | Sinkronisasi penyelesaian komplain (`refund` / `release`) dari Hub Admin. |
| `/api/products/internal/order/:hub_transaction_id/complaint` | `GET` | 🔐 S2S Bearer | 200/menit | Ambil detail komplain beserta tanggapan & tautan perbaikan terbaru dari seller. |

### 7.3 Manajemen Produk Seller & Inspeksi Kurasi Admin
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/products/upload-file` | `POST` | 🛡️ `upload_media` | 5/menit | Unggah berkas utama produk digital (`.zip`, `.rar`, `.pdf`, maks 50 MB) dengan validasi *magic bytes* dan pemindaian ancaman ke R2. |
| `/api/products/admin/all` | `GET` | 🛡️ `view_dashboard` | — | Daftar produk (otomatis difilter milik sendiri untuk seller atau jika diberi `?scope=seller\|personal`; opsional `?include_description=true`). |
| `/api/products/admin/curation-queue` | `GET` | 🛡️ Admin / Manajer Produk | 60/menit | Antrean produk berstatus `pending_review` lengkap dengan pencarian judul/slug/penulis, filter `category_id`, dan urutan `oldest`/`newest`/`price_asc`/`price_desc`. |
| `/api/products/admin/preview-token/:id` | `GET` | 🛡️ `edit_product` | — | Menerbitkan JWT pratinjau produk berumur 15 menit (Anti-IDOR). |
| `/api/products/admin/:id/reviews` | `GET` | 🛡️ `edit_product` | 60/menit | Daftar ulasan & rating pembeli untuk satu produk milik seller/admin (paginasi `limit` & `offset`). |
| `/api/products/admin/:id` & `/api/products/:id` | `GET` | 🛡️ `edit_product` | — | Mengambil detail lengkap satu produk untuk editor (hanya pemilik kecuali `edit_any_product` / Super Admin). |
| `/api/products` | `POST` | 🛡️ `create_product` | 30/menit | Membuat draf produk baru beserta pencatatan *snapshot* awal di `product_price_history`. |
| `/api/products/:id` | `PUT` | 🛡️ `edit_product` | 30/menit | Memperbarui produk, mencatat riwayat perubahan harga jika `price` berubah, dan membersihkan berkas lama yang diganti. |
| `/api/products/:id/submit-review` | `POST` | 🔴 Login (Pemilik) | 30/menit | Mengajukan draf produk (harga ≥ Rp10.000, wajib memiliki foto sampul & berkas utama) ke status `pending_review`. |
| `/api/products/:id/cancel-review` | `POST` | 🔴 Login (Pemilik) | 30/menit | Membatalkan pengajuan kurasi (`pending_review` → `draft`) agar dapat diedit kembali oleh seller. |
| `/api/products/:id/archive` | `PUT` | 🛡️ `edit_product` | 30/menit | Mengarsipkan produk dari etalase publik tanpa menghapus akses unduh pembeli lama. |
| `/api/products/:id` | `DELETE` | 🛡️ `delete_product` | 30/menit | Produk `draft` dihapus permanen beserta berkasnya; produk `published` diarsipkan (*soft delete*, kecuali dimusnahkan paksa oleh Super Admin). |
| `/api/products/admin/:id/files` | `GET` | 🛡️ Admin / Manajer Produk | 60/menit | Menginspeksi struktur isi arsip `.zip` produk secara mendalam (daftar entri file, pemindaian malware/script/path traversal, deteksi `README`/panduan, hitungan berkas *editable*, audit tautan Canva/GDrive/safelink, serta galeri & foto sampel seller). |
| `/api/products/admin/:id/files/preview` | `GET` | 🛡️ Admin / Manajer Produk | 100/menit | Pratinjau aman secara *inline* (dilindungi header `CSP sandbox` & `nosniff`) untuk entri di dalam ZIP (`?source=zip_entry&path=`), berkas utama PDF (`?source=main`), galeri (`?source=gallery`), atau foto sampel (`?source=sample`). |
| `/api/products/admin/:id/download-file` | `GET` | 🛡️ Admin / Manajer Produk | 20/menit | Mengunduh berkas asli produk dari R2 khusus untuk pemeriksaan kurator. |
| `/api/products/admin/:id/approve` | `PUT` | 🛡️ Admin / Manajer Produk | 30/menit | Memindai ulang integritas & malware berkas di R2 (anti-*bait-and-switch* lock pada `file_r2_key`), menerbitkan produk ke `published`, menginvalidasi cache, dan mengirim notifikasi WhatsApp otomatis (`custom_message` opsional). |
| `/api/products/admin/:id/request-revision` | `PUT` | 🛡️ Admin / Manajer Produk | 30/menit | Mengembalikan produk ke status `needs_revision` dengan catatan kurasi wajib (5–1000 kar) serta mengirim notifikasi WhatsApp ke seller. |
| `/api/products/admin/:id/reject` | `PUT` | 🛡️ Admin / Manajer Produk | 30/menit | Menolak produk secara resmi (`status = 'rejected'`) disertai catatan penolakan kurator. |

---

## 8. Ledger Pendapatan, Komisi, Penarikan Dana & Sengketa (`/api/earnings`)

### 8.1 Kebijakan Komisi & Endpoint Finansial Seller (Anti-IDOR — Selalu Terikat `user.id` Token)
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/earnings/policy` | `GET` | 🟢 Publik *(Bearer opsional)* | 60/menit | Mengambil kebijakan potongan platform aktif, minimum harga/penarikan, biaya disbursement bank, dan skema biaya Midtrans (otomatis memperhitungkan promo khusus bila disertai token seller). |
| `/api/earnings/my-commission-status` | `GET` | 🔴 Login | 30/menit | Menampilkan persentase bagi hasil efektif seller saat ini beserta detail promo `seller_fee_overrides` aktif (jika ada). |
| `/api/earnings/summary` | `GET` | 🔴 Login | 30/menit | Ringkasan finansial seller: pendapatan kotor, total komisi, pendapatan bersih, **Saldo Aktif (*Withdrawable*)**, **Saldo Tertahan (*Holding/Disputed*)**, dan total dana yang telah dicairkan. |
| `/api/earnings/transactions` | `GET` | 🔴 Login | 20/menit | Riwayat mutasi penjualan produk milik seller lengkap dengan `payment_method`, status kliring `hold_until`, dan `dispute_status` (terpaginasi). |
| `/api/earnings/products` | `GET` | 🔴 Login | 20/menit | Rincian performa jumlah penjualan dan pendapatan bersih per produk milik seller. |
| `/api/earnings/price-history/:product_id` | `GET` | 🔴 Login | 20/menit | Riwayat perubahan harga suatu produk (hanya pemilik produk atau admin). |
| `/api/earnings/withdrawals` | `GET` | 🔴 Login | 20/menit | Riwayat pengajuan penarikan dana seller (`?status=pending\|completed\|rejected`, terpaginasi). |
| `/api/earnings/withdrawals` | `POST` | 🔴 Login (Seller `approved`) | 5/menit | Mengajukan penarikan seluruh **Saldo Aktif** yang telah melewati masa tunggu kliring dan bebas komplain (`{ bank_details }`). Mengikat baris `sale_transactions` secara atomik untuk mencegah *double withdrawal*. |
| `/api/earnings/withdrawals/:id/cancel` | `POST` | 🔴 Login (Pemilik) | 10/menit | Membatalkan pengajuan penarikan dana milik sendiri selama statusnya masih `pending` dan mengembalikan dana ke Saldo Aktif. |
| `/api/earnings/complaints` | `GET` | 🔴 Login (Seller) | 20/menit | Daftar tiket komplain pembeli atas produk milik seller (`?status=&limit=&offset=`). |
| `/api/earnings/complaints/:id/respond` | `PUT` | 🔴 Login (Pemilik) | 10/menit | Mengirim klarifikasi (`seller_response`) dan tautan berkas perbaikan opsional (`seller_replacement_url`), sekaligus menyinkronkan secara S2S ke Hub. |

### 8.2 Panel Keuangan, Override Komisi & Mediasi Sengketa (Super Admin)
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/earnings/admin/overview` | `GET` | 👑 Super Admin | 10/menit | Ringkasan GMV kotor, pendapatan komisi platform, kewajiban saldo seller, dan transaksi seluruh platform. |
| `/api/earnings/admin/payout/:transaction_id` | `PUT` | 👑 Super Admin | 30/menit | Memperbarui status payout satu transaksi (`transferred` / `skipped`); otomatis diblokir bila transaksi sedang disengketakan atau terikat dalam bundle `withdrawal_requests`. |
| `/api/earnings/admin/fee-config` | `GET` | 👑 Super Admin | 10/menit | Riwayat 50 konfigurasi potongan platform & parameter biaya Midtrans terakhir. |
| `/api/earnings/admin/fee-config` | `POST` | 👑 Super Admin | 5/menit | Menetapkan konfigurasi komisi global baru (`fee_bps`, `min_fee`, `max_fee`, `min_withdrawal_amount`, `min_product_price`, parameter Midtrans, & `bank_disbursement_fee`). Transaksi lama tetap terlindungi sesuai komisi saat terjadi. |
| `/api/earnings/admin/sellers` | `GET` | 👑 Super Admin | 60/menit | Daftar mitra seller aktif untuk pemilihan penerima promo komisi khusus. |
| `/api/earnings/admin/fee-overrides` | `GET` | 👑 Super Admin | 20/menit | Daftar seluruh kebijakan komisi khusus per seller (`?seller_id=&status=`). |
| `/api/earnings/admin/fee-overrides` | `POST` | 👑 Super Admin | 10/menit | Membuat promo/override komisi khusus untuk satu seller (`fee_bps` 0–10000, `waive_disbursement_fee`, `valid_from`, `valid_until`, `label`); otomatis menangguhkan override lama seller tersebut agar tidak tumpang tindih. |
| `/api/earnings/admin/fee-overrides/:id/status` | `PATCH` | 👑 Super Admin | 15/menit | Mengubah status override komisi menjadi `active` atau `suspended`. |
| `/api/earnings/admin/fee-overrides/:id` | `DELETE` | 👑 Super Admin | 10/menit | Menghapus entri override komisi khusus. |
| `/api/earnings/admin/withdrawals` | `GET` | 👑 Super Admin | 20/menit | Daftar seluruh permintaan penarikan dana seller lengkap dengan indikator `waive_disbursement_fee` (`?status=`). |
| `/api/earnings/admin/withdrawals/:id` | `PUT` | 👑 Super Admin | 20/menit | Memproses pencairan dana: `completed` (**wajib** menyertakan `transfer_receipt_url`, menandai seluruh transaksi terikat menjadi `transferred`) atau `rejected` (melepas ikatan transaksi kembali ke Saldo Aktif seller). |
| `/api/earnings/admin/complaints` | `GET` | 👑 Super Admin | 20/menit | Daftar seluruh tiket komplain pembeli lintas toko untuk investigasi & mediasi (`?status=&limit=&offset=`). |
| `/api/earnings/admin/complaints/:id/resolve` | `PUT` | 👑 Super Admin | 20/menit | Putusan akhir sengketa (`{ action: 'refund' \| 'release', admin_notes? }`). `refund` mengkreditkan Saldo Akun pembeli di Hub via S2S secara sinkron lalu membatalkan transaksi seller; `release` menolak komplain dan mencairkan dana ke Saldo Aktif seller. |

---

## 9. Penyimpanan & Penyajian Media (`/api/media`)

| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/media/avatars/:r2_key` | `GET` | 🟢 Publik | — | Menyajikan gambar foto profil pengguna dari R2 (Cache publik panjang, bebas `noindex`). |
| `/api/media/covers/:r2_key` | `GET` | 🟢 Publik | — | Menyajikan gambar foto sampul profil/etalase seller. |
| `/api/media/store-backgrounds/:r2_key` | `GET` | 🟢 Publik | — | Menyajikan gambar wallpaper kustom *Store Appearance Studio*. |
| `/api/media/sample-products/:r2_key` | `GET` | 🟢 Publik | — | Menyajikan foto sampel produk kurasi mitra seller. |
| `/api/media/:r2_key` | `GET` | 🟢 Publik | — | Menyajikan gambar konten artikel dan sampul/galeri produk digital (Cache 1 tahun). |
| `/api/media` | `POST` | 🛡️ `upload_media` | 30/menit | Mengunggah gambar editor (`type`: `content` maks 3 MB, `avatar` maks 2 MB, `featured` maks 2 MB; validasi *magic bytes* JPG/PNG/WEBP/GIF). |
| `/api/media/:id` | `DELETE` | 🛡️ `delete_media` | — | Menghapus berkas media (hanya pemilik kecuali `delete_any_media` / Super Admin) dan membersihkan referensinya di artikel/produk. |
| `/api/media/admin/gc-cleanup` | `POST` | 🛡️ `delete_media` (Admin) | 5/menit | Memicu pembersihan manual *Garbage Collector* berkas yatim (*orphan*) R2 untuk marketplace dan artikel. |

---

## 10. Dashboard, Analitik Trafik Toko & Saran Tren (`/api/dashboard`, `/api/trends`)

| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/dashboard/stats` | `GET` | 🛡️ `view_dashboard` | 20/menit | Ringkasan cepat jumlah total artikel (`DB_POSTS`), pengguna (`DB`), dan berkas media (`DB_MEDIA`). |
| `/api/dashboard/analytics` | `GET` | 🛡️ `view_dashboard` | 30/menit | Analitik komprehensif multi-periode (`?period=7d\|30d\|6m\|1y\|all`, opsional `?scope=personal\|seller`) yang mencakup tren artikel, performa produk, serta metrik *conversion funnel* toko (tayangan → intensi checkout → penjualan lunas). |
| `/api/dashboard/analytics/traffic` | `GET` | 🛡️ `view_dashboard` | 30/menit | Rincian agregasi trafik toko & produk (`store_views`, `product_views`, `checkout_intents`), persentase sumber kunjungan (WhatsApp, Instagram, TikTok, Google, Direct, dll.), dan distribusi perangkat pengunjung (`?period=`). |
| `/api/trends/suggest` | `GET` | 🔴 Login | — | Rekomendasi topik dan kata kunci tren pencarian pendidikan untuk membantu ide penulisan artikel (ber-cache Edge). |

---

## 11. Pengaturan Situs & Template WhatsApp (`/api/settings`)

| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/api/settings` | `GET` | 🟢 Publik | — | Mengambil pengaturan situs publik yang aman ditampilkan ke klien (nama situs, deskripsi meta, logo, dll.). |
| `/api/settings/all` | `GET` | 🛡️ `manage_settings` | — | Mengambil seluruh pengaturan situs termasuk semua template notifikasi WhatsApp otomatis yang digabungkan dengan nilai baku (*default merge*). |
| `/api/settings` | `PUT` | 🛡️ `manage_settings` | 30/menit | Memperbarui konfigurasi situs global serta template pesan WhatsApp kustom (menginvalidasi cache KV template terkait). |

---

## 12. Mesin Dokumen Legal & Halaman Statis (`/api/legal`, `/tos`, `/privacy`)

| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/tos` | `GET` | 🟢 Publik | — | Merender halaman HTML statis ramah mesin pencari: otomatis menyajikan **Syarat Penulis (`writer_terms`)** jika diakses dari `seo.asisten-guru.id` dan **Syarat Mitra Seller (`seller_terms`)** jika diakses dari `mitra.asisten-guru.id`. |
| `/privacy` | `GET` | 🟢 Publik | — | Merender halaman HTML statis Kebijakan Privasi (`seller_privacy`) lengkap dengan header kanonikal. |
| `/api/terms/seller` & `/api/terms/writer` | `GET` | 🟢 Publik | 60/menit | Alias kompatibilitas JSON untuk `/api/auth/terms/seller` dan `/api/auth/terms/writer`. |
| `/api/legal/public/:id` | `GET` | 🟢 Publik | 100/menit | Mengambil dokumen legal terbitan aktif dalam format JSON berdasarkan ID (`seller_terms`, `seller_privacy`, `writer_terms`). |
| `/api/legal/public/:id/html` | `GET` | 🟢 Publik | 120/menit | Merender dokumen legal tertentu langsung sebagai halaman HTML utuh. |
| `/api/legal/admin/documents` | `GET` | 👑 Super Admin | 60/menit | Daftar seluruh dokumen legal beserta nomor versi aktif dan metadata penyunting terakhir. |
| `/api/legal/admin/documents/:id` | `GET` | 👑 Super Admin | 60/menit | Mengambil naskah lengkap satu dokumen legal untuk editor admin. |
| `/api/legal/admin/documents/:id` | `PUT` | 👑 Super Admin | 20/menit | Menerbitkan pembaruan dokumen legal, menyimpan versi sebelumnya ke `legal_document_revisions` (audit trail kepatuhan UU PDP), dan menghapus cache KV. |
| `/api/legal/admin/documents/:id/revisions` | `GET` | 👑 Super Admin | 30/menit | Mengambil daftar riwayat revisi suatu dokumen legal. |
| `/api/legal/admin/documents/:id/rollback/:revId` | `POST` | 👑 Super Admin | 10/menit | Mengembalikan (*rollback*) dokumen legal aktif ke *snapshot* revisi terdahulu secara aman. |

---

## 13. Sitemap XML Bertingkat & SEO (`/sitemap*.xml`, `/robots.txt`)

| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/sitemap.xml` | `GET` | 🟢 Publik | Indeks utama sitemap XML (mencakup sub-sitemap artikel, produk, taksonomi, dan penulis/toko; cache 1 jam). |
| `/sitemap-posts-:page.xml` | `GET` | 🟢 Publik | Sub-sitemap artikel `published` (paginasi otomatis maks 1.000 URL per halaman). |
| `/sitemap-products-:page.xml` | `GET` | 🟢 Publik | Sub-sitemap produk `published` milik seller terverifikasi (maks 1.000 URL per halaman). |
| `/sitemap-taxonomy.xml` | `GET` | 🟢 Publik | Sub-sitemap seluruh kategori artikel, kategori produk, dan tag aktif. |
| `/sitemap-authors.xml` | `GET` | 🟢 Publik | Sub-sitemap halaman profil penulis aktif dan etalase toko kreator. |
| `/robots.txt` | `GET` | 🟢 Publik | Direktif perayapan robot pencari dan penunjuk lokasi `sitemap.xml` kanonikal. |

---

## 14. AI Agent Model Context Protocol (MCP) & OAuth 2.1 PKCE (`/mcp`, `/api/mcp-*`)

Seluruh koneksi asisten AI wajib menggunakan domain resmi dengan *Domain Masking* penuh:
- **Portal Penulis (Klub 85+):** `https://seo.asisten-guru.id/mcp` (token `ag_writer_*`)
- **Portal Mitra Seller:** `https://mitra.asisten-guru.id/mcp` (token `ag_seller_*`)

### 14.1 Gateway Protokol MCP, Skema OpenAPI & REST Actions
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/mcp` | `POST` / `ALL` | 🔑 Bearer Agent Token / OAuth 2.1 | 60/menit per token | Endpoint *Native Stateless Streamable HTTP MCP* (JSON-RPC 2.0 & SSE) sekaligus *Shorthand JSON Gateway* (`{ "tool": "...", "arguments": {...} }`). Otomatis mengisolasi ketersediaan *tools* berdasarkan portal (`seo` vs `mitra`) dan hak akses RBAC real-time. Navigasi `GET text/html` dari browser biasa otomatis dialihkan `302` ke halaman utama dashboard. |
| `/mcp/openapi.json` & `/openapi.json` | `GET` | 🟢 Publik | 60/menit | Skema dinamis **OpenAPI 3.0.1** untuk integrasi satu klik (*Import from URL*) pada ChatGPT Custom GPT Actions (mendukung `?auth=bearer` untuk mode API Key atau default OAuth 2.1). |
| `/.well-known/ai-plugin.json` | `GET` | 🟢 Publik | 60/menit | Manifest penemuan plugin AI yang menyesuaikan deskripsi dan *scopes* antara `seo.asisten-guru.id` dan `mitra.asisten-guru.id`. |
| `/mcp/identity` | `GET` | 🔑 Bearer Agent Token | 60/menit | Memeriksa identitas akun, status kurasi penulis/seller, dan cakupan izin agen AI aktif. |
| `/mcp/article/sop` | `GET` | 🔑 Writer Token (`ag_writer_*`) | 60/menit | Mengambil pedoman mutu redaksi dan rubrik penilaian **Klub 85+ (SEO & GEO)**. |
| `/mcp/article/categories` | `GET` | 🔑 Writer Token (`ag_writer_*`) | 60/menit | Mengambil daftar kategori resmi dan tag artikel di CMS. |
| `/mcp/article/seo-geo` | `POST` | 🔑 Writer Token (`ag_writer_*`) | 60/menit | Mengevaluasi skor SEO & GEO naskah (`title`, `content`, `focus_keyword`, `secondary_keywords` maks 5) terhadap 14 parameter Klub 85+ beserta rekomendasi perbaikan. |
| `/mcp/article/drafts` | `GET` | 🔑 Writer Token (`ag_writer_*`) | 60/menit | Menampilkan daftar artikel penulis (`?status_filter=all\|draft\|revision\|pending_review\|published\|has_revision` & `?limit=1..50`) lengkap dengan status revisi pasca-terbit. |
| `/mcp/article/detail` | `GET` | 🔑 Writer Token (`ag_writer_*`) | 60/menit | Membaca isi lengkap HTML artikel, metadata SEO/GEO, catatan editor, dan *working copy* revisi pasca-terbit (`?post_id=`, `?id=`, atau `?slug=`). |
| `/mcp/article/create` | `POST` | 🔑 Writer Token (`ag_writer_*`) | 60/menit | Menyimpan naskah artikel baru sebagai `draft` berstandar Klub 85+. |
| `/mcp/article/update` | `POST` | 🔑 Writer Token (`ag_writer_*`) | 60/menit | Memperbarui draf artikel (`posts`) atau membuat/memperbarui draf revisi pasca-terbit *zero-downtime* (`post_revisions`) pada artikel `published` (mendukung edit penuh maupun parsial `find_text`/`replace_text`/`append_content`/`prepend_content`). |
| `/mcp/product/sop` | `GET` | 🔑 Seller Token (`ag_seller_*`) | 60/menit | Mengambil pedoman kelayakan kurasi produk digital dan aturan etalase mitra seller. |
| `/mcp/product/categories` | `GET` | 🔑 Seller Token (`ag_seller_*`) | 60/menit | Mengambil daftar kategori produk digital yang valid di marketplace. |
| `/mcp/product/drafts` | `GET` | 🔑 Seller Token (`ag_seller_*`) | 60/menit | Menampilkan daftar draf produk milik seller beserta status kurasinya. |
| `/mcp/product/detail` | `GET` | 🔑 Seller Token (`ag_seller_*`) | 60/menit | Membaca detail lengkap draf produk digital (`?product_id=`, `?id=`, atau `?slug=`). |
| `/mcp/product/create` | `POST` | 🔑 Seller Token (`ag_seller_*`) | 60/menit | Membuat draf produk digital baru ke toko milik seller aktif. |
| `/mcp/product/update` | `POST` | 🔑 Seller Token (`ag_seller_*`) | 60/menit | Memperbarui draf produk digital milik sendiri secara penuh maupun parsial (`find_text`/`replace_text`/`append_description`/`prepend_description`). |

### 14.2 Discovery OAuth 2.1 PKCE & Manajemen Kunci MCP
| Endpoint | Method | Proteksi | Rate Limit | Keterangan |
| :--- | :---: | :--- | :---: | :--- |
| `/.well-known/oauth-protected-resource` & `/mcp` | `GET` | 🟢 Publik | 60/menit | Metadata sumber daya terproteksi OAuth 2.1 (RFC 9728) sesuai domain portal aktif. |
| `/.well-known/oauth-authorization-server` | `GET` | 🟢 Publik | 60/menit | Metadata server otorisasi OAuth 2.1 (RFC 8414) dengan kewajiban `code_challenge_methods_supported: ["S256"]`. |
| `/api/mcp-oauth/register` | `POST` | 🟢 Publik | 15/menit | *Dynamic Client Registration* (RFC 7591) dengan validasi ketat daftar putih `redirect_uris` asisten AI resmi (Claude, ChatGPT/OpenAI, loopback lokal). |
| `/api/mcp-oauth/authorize` | `GET` | 🟢 Publik | 20/menit | Titik masuk OAuth 2.1 PKCE (`S256`); menyimpan sesi PKCE klien dan meneruskan otorisasi pengguna ke SSO Hub Utama (`https://asisten-guru.id/?sso_login=1&...`). |
| `/api/mcp-oauth/callback` | `GET` | 🟢 Publik | 20/menit | Menerima kode SSO dari Hub secara atomik (anti-*replay*), menukarnya ke `/api/sso/exchange`, memverifikasi RBAC & status non-blacklist (serta memblokir Super Admin), lalu mengembalikan *authorization code* satu kali pakai ke klien AI. |
| `/api/mcp-oauth/token` | `POST` | 🟢 Publik (PKCE Verifier) | 10/menit | Memverifikasi `code_verifier` S256, memangkas kunci lama bila melebihi kuota (maks 5 kunci aktif/pengguna), dan menerbitkan token `ag_writer_*` / `ag_seller_*` berumur 30 hari. |
| `/api/mcp-keys/guidelines` | `GET` | 🔴 Login *(Non-Super Admin & Non-Blacklisted)* | 60/menit | Mengambil skema dinamis ceklis SEO/GEO terbaru, SOP Penulis Klub 85+, dan SOP Mitra Seller untuk ditampilkan pada tab Integrasi AI di dashboard. |
| `/api/mcp-keys` | `GET` | 🔴 Login *(Non-Super Admin & Non-Blacklisted)* | 30/menit | Menampilkan daftar kunci API MCP aktif milik pengguna beserta kelayakan `eligible_for_writer` & `eligible_for_seller`. |
| `/api/mcp-keys` | `POST` | 🔴 Login *(Non-Super Admin & Non-Blacklisted)* | 10/menit | Membuat kunci API MCP baru yang disimpan hanya dalam bentuk hash SHA-256 dengan masa berlaku wajib **1–90 hari** sesuai `domain_scope` (`writer`, `seller`, atau `all`). |
| `/api/mcp-keys/:id` | `DELETE` | 🔴 Login (Pemilik) | 20/menit | Mencabut dan menghapus kunci API MCP milik sendiri secara permanen (Anti-IDOR). |

---

## 15. Arsitektur Routing Edge Reverse Proxy (`seo` & `mitra`)

Kedua domain portal kreator dilayani oleh Worker Reverse Proxy mandiri pada zona utama `asisten-guru.id`:
1. **`worker-seo-asisten-guru` (`https://seo.asisten-guru.id`)** — Memasking origin UI `asisten-guru.my.id` dan API `cms.asisten-guru.my.id`.
2. **`worker-mitra-asisten-guru` (`https://mitra.asisten-guru.id`)** — Memasking origin UI `mitra.asisten-guru.my.id` dan API `cms.asisten-guru.my.id`.

**Kontrak Perilaku Seragam pada Kedua Edge Proxy:**
- **Same-Origin Cookie Rewrite:** Menghapus atribut `Domain=` pada seluruh header `Set-Cookie` dari backend sehingga sesi `refresh_token` terikat secara *Host-Only* pada `seo.asisten-guru.id` atau `mitra.asisten-guru.id` dan menghapus metadata internal origin.
- **Anti-Indexing Host Internal & Anti-Kanibalisme SEO:** Mengalihkan `301` trafik langsung pada `*.asisten-guru.my.id` beserta `X-Robots-Tag: noindex`, serta mengalihkan `301` seluruh akses `/blog*` dan `/toko*` ke domain kanonikal **`https://asisten-guru.id`**.
- **Proteksi Browser pada `/mcp`:** Permintaan `GET` dari peramban manusia (`Accept: text/html` tanpa `text/event-stream`) pada `/mcp*` langsung dialihkan `302` ke `/` dashboard.
- **Caching Edge Dokumen Legal & Sitemap:** Menyajikan `/tos`, `/privacy`, `/robots.txt`, dan `/sitemap.xml` dengan cache Edge 24 jam serta header `Link: <...>; rel="canonical"`.
- **SPA Fallback & Security Headers:** Menyajikan `index.html` untuk rute navigasi SPA dan menyematkan header `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, serta `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
