<p align="center">
  <img src="./logo3.svg" alt="Asisten Guru CMS Logo" width="200" />
</p>

<h1 align="center">Asisten Guru — Headless CMS, Digital Marketplace & AI MCP Engine</h1>

<p align="center">
  <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" />
  <img src="https://img.shields.io/badge/Edge-Cloudflare%20Workers-orange.svg" alt="Edge Runtime" />
  <img src="https://img.shields.io/badge/Database-7x%20Cloudflare%20D1%20SQLite-blue.svg" alt="D1 SQLite" />
  <img src="https://img.shields.io/badge/Storage-Cloudflare%20R2%20%2B%20KV-purple.svg" alt="R2 & KV Storage" />
  <img src="https://img.shields.io/badge/AI%20Protocol-MCP%20%2B%20OAuth%202.1%20PKCE-10b981.svg" alt="Model Context Protocol" />
  <img src="https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%20%2B%20Tailwind%20v4-61dafb.svg" alt="React 19" />
</p>

<p align="center">
  Mesin inti <b>Headless Editorial CMS (SEO &amp; GEO Klub 85+)</b>, <b>Marketplace Produk Edukasi Digital</b>, <b>Ledger Keuangan &amp; Escrow Kreator</b>, serta <b>Gateway AI Agent Model Context Protocol (MCP)</b> berkinerja tinggi berbasis Serverless Edge untuk ekosistem <b>Asisten Guru</b> (<code>asisten-guru.id</code>).
</p>

---

## 📖 Daftar Isi

1. [Ikhtisar Ekosistem & Peran Aplikasi](#-ikhtisar-ekosistem--peran-aplikasi)
2. [Arsitektur Sistem & Aliran Data](#-arsitektur-sistem--aliran-data)
3. [Komponen Monorepo (5 Workspace Packages)](#-komponen-monorepo-5-workspace-packages)
4. [Arsitektur Multi-Database D1 (7 Domain Bindings)](#-arsitektur-multi-database-d1-7-domain-bindings)
5. [Pilar Fitur & Alur Bisnis Utama](#-pilar-fitur--alur-bisnis-utama)
6. [Panduan Developer: Kontrak API & Integrasi Hub](#-panduan-developer-kontrak-api--integrasi-hub)
7. [Otomasi Cron Worker & Kebijakan Retensi Data](#-otomasi-cron-worker--kebijakan-retensi-data)
8. [Struktur Direktori Terpadu](#-struktur-direktori-terpadu)
9. [Panduan Pengembangan Lokal (Local Development)](#-panduan-pengembangan-lokal-local-development)
10. [Panduan Deployment Produksi (Zero-Downtime)](#-panduan-deployment-produksi-zero-downtime)
11. [Standar Keamanan, Kepatuhan & Dokumentasi Terkait](#-standar-keamanan-kepatuhan--dokumentasi-terkait)

---

## 🌐 Ikhtisar Ekosistem & Peran Aplikasi

Repositori **`CMS3`** merupakan tulang punggung (*core backend & creator portals*) dari ekosistem pendidikan **Asisten Guru**. Sistem ini memisahkan antarmuka kerja kreator/internal dari antarmuka pembaca/pembeli publik melalui pendekatan **Headless API-First & Micro-Frontends**:

- **Studio Penulis, Redaksi & Admin (`seo.asisten-guru.id`)** — Ruang kerja terpadu bagi penulis artikel edukasi, editor redaksi, dan Super Admin untuk memproduksi konten berstandar **Klub 85+ (SEO + GEO)**, mengkurasi produk/mitra, mengelola keuangan, serta mengatur dokumen legal dan konfigurasi sistem.
- **Portal Mitra Kreator & Seller (`mitra.asisten-guru.id`)** — Portal mandiri bagi guru kreator untuk mendaftar sebagai penjual, mendesain tampilan etalase mikro-toko (*Store Appearance Studio*), mengunggah produk edukasi digital terproteksi, memantau analitik trafik/konversi, membalas komplain pembeli, dan mencairkan penghasilan.
- **Hub Utama Publik (`asisten-guru.id` — *Repositori Terpisah*)** — Antarmuka publik utama tempat guru dan siswa membaca artikel (`/blog/*`), menjelajahi etalase toko (`/toko/<slug>`), masuk dengan akun tunggal (*Single Sign-On*), melakukan pembayaran via Midtrans/Saldo Akun, mengonfirmasi pesanan selesai, dan mengunduh materi digital.
- **Gateway AI Agent MCP (`/mcp`)** — Antarmuka protokol mesin berstandar **Model Context Protocol (MCP)** dan **OpenAPI 3.0.1** dengan autentikasi **OAuth 2.1 PKCE** maupun API Key terisolasi, memungkinkan penulis dan seller mengelola draf artikel/produk langsung dari Claude, ChatGPT Custom Actions, Cursor, atau asisten AI lainnya.

---

## 🚀 Arsitektur Sistem & Aliran Data

```mermaid
flowchart TD
    subgraph Actors ["Pengguna & Klien"]
        AdminEditor["Super Admin & Editor Redaksi"]
        Writer["Penulis Konten"]
        Seller["Mitra Kreator / Seller"]
        PublicBuyer["Pembaca & Pembeli Publik"]
        AIAgent["AI Agents<br/>(Claude, ChatGPT Actions, MCP Clients)"]
    end

    subgraph EdgeProxies ["Edge Reverse Proxies & Domain Masking (*.asisten-guru.id)"]
        ProxySEO["worker-seo-asisten-guru<br/>seo.asisten-guru.id<br/>(Host-Only Cookie, Legal Cache, Anti-Index *.my.id)"]
        ProxyMitra["worker-mitra-asisten-guru<br/>mitra.asisten-guru.id<br/>(Host-Only Cookie, Legal Cache, 301 Canonical Guard)"]
        WAF["Cloudflare WAF + Turnstile + Tiered Rate Limiter"]
    end

    subgraph Frontends ["Aplikasi Antarmuka (Micro-Frontends)"]
        UI_Studio["UI (Studio Penulis, Redaksi & Admin CMS)<br/>React 19 + Vite + Tailwind v4"]
        UI_Mitra["UI-Mitra (Portal Seller & Store Appearance Studio)<br/>React 19 + Vite + Tailwind v4"]
        Hub_App["Hub Utama Publik (asisten-guru.id)<br/>SSR Blog & Toko, SSO Identity, Checkout & Wallet"]
    end

    subgraph CoreBackend ["Core Backend Engine (src/ — Hono.js on Cloudflare Workers)"]
        Middlewares["Security Layer<br/>(Strict CORS, Body Limit, JWT/RBAC, XSS Sanitizer, Error Masking)"]
        RestRoutes["REST API Modules<br/>(/api/auth, /users, /posts, /products, /earnings,<br/>/media, /categories, /tags, /dashboard, /legal, /settings)"]
        SeoGeoEngine["SEO & GEO Engine (Klub 85+)<br/>+ Zero-Downtime Staged Revisions"]
        McpGateway["Stateless MCP & OAuth 2.1 PKCE Gateway<br/>(/mcp, /mcp/*, /api/mcp-oauth/*, /api/mcp-keys/*)"]
        CronWorker["Scheduled Cron Worker (*/15 * * * *)<br/>(S2S Sync Queue, Wallet Reconciler, Daily R2 GC & Purge)"]
    end

    subgraph DataLayer ["Infrastruktur Penyimpanan Terisolasi"]
        D1_Cluster[("7x Cloudflare D1 Databases<br/>DB | DB_POSTS | DB_PRODUCTS | DB_MEDIA<br/>DB_TRANSACTIONS | DB_ANALYTICS | DB_LOGS")]
        KV_Store[("Cloudflare KV<br/>Rate Limit, Legal & Public Cache, GC Locks")]
        R2_Bucket[("Cloudflare R2 Bucket<br/>Media Gambar Publik & Arsip Produk Terproteksi")]
    end

    AdminEditor --> ProxySEO
    Writer --> ProxySEO
    Seller --> ProxyMitra
    PublicBuyer --> Hub_App
    AIAgent -->|"MCP JSON-RPC / SSE / REST + OAuth 2.1 PKCE"| ProxySEO
    AIAgent -->|"MCP JSON-RPC / SSE / REST + OAuth 2.1 PKCE"| ProxyMitra

    ProxySEO --> UI_Studio
    ProxyMitra --> UI_Mitra
    ProxySEO -->|"/api/*, /mcp*, /.well-known/*, /tos, /privacy"| WAF
    ProxyMitra -->|"/api/*, /mcp*, /.well-known/*, /tos, /privacy"| WAF
    Hub_App <-->|"Public Catalog/Posts + S2S RS256 JWT & Secret"| WAF

    WAF --> Middlewares
    Middlewares --> RestRoutes
    Middlewares --> McpGateway
    RestRoutes --> SeoGeoEngine
    McpGateway --> SeoGeoEngine

    RestRoutes --> D1_Cluster
    RestRoutes --> KV_Store
    RestRoutes --> R2_Bucket
    McpGateway --> D1_Cluster
    McpGateway --> R2_Bucket
    CronWorker --> D1_Cluster
    CronWorker --> KV_Store
    CronWorker --> R2_Bucket
    CronWorker -->|"Trigger Sync & Reconcile"| Hub_App
```

---

## 🧩 Komponen Monorepo (5 Workspace Packages)

Repositori ini dikelola sebagai monorepo berbasis **pnpm workspace** ([pnpm-workspace.yaml](./pnpm-workspace.yaml)) yang terdiri dari **5 paket terintegrasi**:

| Direktori | Nama Paket / Service | Domain Publik / Origin | Peran & Tanggung Jawab Utama |
| :--- | :--- | :--- | :--- |
| `.` (`src/`) | **`CMS3`** (Core Backend Worker) | `cms.asisten-guru.my.id` *(dimasking oleh proxy)* | Mesin utama REST API berbasis Hono.js, orkestrasi 7 database D1, penyimpanan R2 & KV, mesin analisis SEO/GEO Klub 85+, S2S verifikasi RS256 ke Hub, pengiriman notifikasi WhatsApp, Native MCP Server, dan Cron Scheduler. |
| `UI/` | **Studio Penulis, Redaksi & Admin CMS** | Disajikan di `seo.asisten-guru.id` *(origin: `asisten-guru.my.id`)* | SPA React 19 dwifungsi: **(1) Studio Penulis** untuk onboarding penulis via SSO Hub, penulisan artikel Klub 85+, pengajuan revisi pasca-terbit, & kunci AI MCP; **(2) Panel Redaksi & Super Admin** untuk kurasi artikel/produk, persetujuan penulis/seller, panel keuangan/payout/komplain, manajemen RBAC, MCP blacklist, dan dokumen legal. |
| `UI-Mitra/` | **Portal Mitra Kreator & Seller** | Disajikan di `mitra.asisten-guru.id` *(origin: `mitra.asisten-guru.my.id`)* | SPA React 19 khusus guru/kreator penjual: onboarding mitra via SSO Hub, manajemen modul digital, **Store Appearance Studio**, penguncian **Seller Vanity Slug**, analitik trafik & *conversion funnel*, simulator komisi, pencairan dana, mediasi komplain pembeli, dan kunci AI MCP seller. Panduan detail: [UI-Mitra/README.md](./UI-Mitra/README.md). |
| `worker-seo-asisten-guru/` | **Edge Proxy Studio SEO & Admin** | `seo.asisten-guru.id` | Worker reverse proxy pada zona domain utama: penyelubungan (*masking*) penuh origin internal, penulisan ulang cookie `Set-Cookie` menjadi *Host-Only Same-Origin*, penyajian `/tos` (`writer_terms`) & `/privacy` ber-cache Edge 24 jam, penerusan `/api/*` & `/mcp*` penulis, blokir indeks `*.my.id`, dan 301 redirect `/blog` & `/toko` ke Hub utama. |
| `worker-mitra-asisten-guru/` | **Edge Proxy Portal Mitra** | `mitra.asisten-guru.id` | Worker reverse proxy khusus portal seller: penyelubungan penuh origin internal, *Host-Only Same-Origin* cookie rewrite, penyajian `/tos` (`seller_terms`) & `/privacy`, penerusan `/api/*` & `/mcp*` seller, proteksi rute `/mcp` dari navigasi browser biasa, SPA fallback, dan header keamanan ketat. |

---

## 🗄️ Arsitektur Multi-Database D1 (7 Domain Bindings)

Untuk menghilangkan *write-lock contention* SQLite, mengisolasi kuota penyimpanan per domain, dan menjaga latensi kueri di bawah puluhan milidetik, lapisan basis data dibagi menjadi **7 binding Cloudflare D1 terpisah** (lihat templat konfigurasi di [wrangler.jsonc.example](./wrangler.jsonc.example)):

| Binding (`c.env.*`) | Nama Database D1 | Domain & Peran Utama | Tabel Aktif di Dalamnya |
| :--- | :--- | :--- | :--- |
| **`DB`** | `cms-db` | **IAM, RBAC, Auth, SSO, MCP Keys, Settings & Legal** | `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `refresh_tokens`, `password_resets`, `oauth_states`, `api_keys`, `mcp_oauth_sessions`, `settings`, `legal_documents`, `legal_document_revisions` |
| **`DB_POSTS`** | `cms_asisten_guru` | **Editorial, Artikel, Revisi Pasca-Terbit & Pencarian FTS5** | `posts` *(denormalisasi author & kategori untuk zero cross-DB join)*, `post_revisions`, `categories` (`type='article'`), `tags`, `post_tags`, `posts_search` *(FTS5 virtual table + triggers)* |
| **`DB_PRODUCTS`** | `cms-products-db` | **Katalog Marketplace Produk Digital, Ulasan & Riwayat Harga** | `products`, `categories` (`type='product'`), `product_reviews`, `product_price_history` |
| **`DB_MEDIA`** | `cms-media-db` | **Registri Metadata Berkas Media R2** | `media` |
| **`DB_TRANSACTIONS`** | `cms-transactions-db` | **Ledger Keuangan, Komisi Dinamis, Payout & Sengketa Order** | `sale_transactions`, `withdrawal_requests`, `order_complaints`, `admin_fee_config`, `seller_fee_overrides` |
| **`DB_ANALYTICS`** | `cms-analytics-db` | **Telemetri Harian Etalase & Produk Seller** | `store_daily_analytics` *(agregasi deterministik `store_view`, `product_view`, `checkout_intent` per sumber trafik & perangkat)* |
| **`DB_LOGS`** | `cms-logs-db` | **Audit Trail Admin, Log WhatsApp & 301 Slug Redirect** | `admin_audit_logs`, `wa_notification_logs`, `slug_history` |

> **Catatan Arsitektur Lintas-DB:** Kueri agregasi analitik dan redirect SEO menerapkan pola *Federated Dual-Read* dengan *graceful fallback* otomatis sehingga ketiadaan sementara pada satu binding sekunder tidak pernah menjatuhkan layanan utama.

---

## ✨ Pilar Fitur & Alur Bisnis Utama

### 1. Studio Editorial, Standar Mutu "Klub 85+" (SEO + GEO) & Revisi Zero-Downtime ✍️
- **Single Source of Truth SEO & GEO (`src/services/seo-geo-engine.ts`):** Mesin evaluasi terpusat yang mengukur kelayakan artikel pada dua dimensi sekaligus:
  - **SEO Klasik:** Kata kunci fokus di H1/100 kata pertama/H2, densitas kata kunci natural (0,5%–2,5%), kata kunci turunan/LSI semantik (maks. 5), hierarki sub-heading H2/H3, jaringan tautan internal, batas tautan rujukan eksternal, serta wajib atribut `alt` dan lisensi gambar dalam `<figure><figcaption>`.
  - **GEO (*Generative Engine Optimization*):** Struktur jawaban langsung, tabel/daftar terstruktur, sudut pandang orisinal, dan kelengkapan entitas agar naskah diprioritaskan oleh mesin jawaban AI (*Google AI Overviews, Perplexity, ChatGPT Search*).
  - **Ambang Klub 85+:** Naskah dengan **Skor SEO ≥ 85** dan **Skor GEO ≥ 85** memperoleh status kelayakan prioritas redaksi.
- **Onboarding & Kurasi Penulis via SSO Hub:** Calon penulis masuk menggunakan SSO Hub (`?app_id=seo-60936`), melengkapi portofolio & niche utama, lalu dievaluasi oleh Editor/Admin sebelum diberikan peran `role-writer` secara atomik.
- **Alur Revisi Artikel Terbit *Zero-Downtime* (`post_revisions`):**
  - Artikel yang sudah `published` **tidak pernah diturunkan** saat diperbarui oleh penulis maupun ketika diminta revisi oleh Redaksi (`POST /api/posts/:id/revision/request`).
  - Seluruh suntingan disimpan di tabel kerja `post_revisions` dengan *Optimistic Concurrency Control* (`version`) dan invarian maksimal 1 revisi aktif per artikel.
  - Saat disetujui Editor (`POST /api/posts/:id/revision/approve`), perubahan diterapkan secara atomik ke artikel live, mempertahankan `published_at`, mencatat redirect **301** ke `slug_history` apabila slug berubah, membersihkan media orphan, dan menginvalidasi cache KV. Tersedia pula tombol darurat `unpublish-revision` jika konten live harus segera ditarik.

### 2. Marketplace Produk Digital, Store Appearance Studio & Seller Vanity Slug 🛍️
- **Penyimpanan & Pengunduhan Aset Digital Terproteksi:**
  - Berkas produk edukasi (`.zip`, `.rar`, `.pdf` hingga 50MB) diperiksa melalui validasi *magic bytes* (`magic-bytes.ts`), inspeksi struktur arsip (`zip-parser.ts`), dan pemindaian berkas berbahaya (`malware-scanner.ts`) sebelum disimpan ke R2 dengan kunci terisolasi.
  - URL internal objek R2 tidak pernah diekspos ke publik; pengunduhan hanya dilayani secara streaming melalui verifikasi S2S bertanda tangan dari Hub setelah pembelian sah.
- **Store Appearance Studio (`UI-Mitra`):** Studio desain mikro-toko tanpa koding dengan pratinjau langsung yang disinkronkan 1:1 ke halaman `/toko/:slug` di Hub:
  - **5 Preset Tema Edukatif** (*Emerald Scholar, Royal Academy, Sunset Educator, Minimalist Slate, Creative Violet*), opsi gradien/warna solid/wallpaper kustom R2, dan **Google Fonts Explorer**.
  - **Smart Contrast Guard:** Perhitungan luminansi latar belakang otomatis berstandar **ITU-R BT.601** serta fitur *Glassmorphism Profile Card* satu klik demi menjamin keterbacaan teks.
  - **Section Manager Modular:** Pengaturan aktif/nonaktif dan pengurutan blok halaman (`profile`, `social_links`, `video_teaser`, `featured_product`, `catalog`, `faq`).
- **Seller Vanity Slug Permanen:** Mitra yang telah disetujui (`approved`) dapat mengklaim URL toko unik (`https://asisten-guru.id/toko/<slug>`) dengan validasi *debounced* real-time dan penguncian permanen 1x seumur hidup demi menjaga keutuhan tautan yang telah dibagikan.
- **Notifikasi WhatsApp Otomatis:** Persetujuan/penolakan seller serta kurasi/permintaan revisi produk secara otomatis memicu pengiriman pesan WhatsApp di latar belakang menggunakan template yang dapat dikustomisasi Admin (`/api/settings/all`).

### 3. AI Agent Model Context Protocol (MCP) & OAuth 2.1 PKCE Gateway 🤖
- **Isolasi Domain & Hak Akses Ketat:**
  - **`https://seo.asisten-guru.id/mcp`** — Khusus **Penulis** (`ag_writer_*`): mengekspos tools pedoman SOP Klub 85+, daftar kategori/tag, analisis skor SEO/GEO, pembacaan daftar & detail artikel/revisi, pembuatan draf artikel, pengunggahan media gambar, serta pembaruan parsial (`find_text`/`replace_text`/`append_content`) maupun penuh termasuk revisi pasca-terbit *zero-downtime*.
  - **`https://mitra.asisten-guru.id/mcp`** — Khusus **Seller** (`ag_seller_*`): mengekspos tools SOP kurasi produk mitra, daftar kategori produk, pembacaan draf produk, pembuatan & pembaruan draf produk digital, serta pengunggahan media produk.
- **Kompatibilitas Multi-Klien (Dual-Mode Transport):** Mendukung protokol native *Streamable HTTP / JSON-RPC 2.0 / SSE* untuk Claude Desktop, Claude.ai, & Cursor, sekaligus *Shorthand JSON* dan skema otomatis **OpenAPI 3.0.1** (`/mcp/openapi.json` & `/.well-known/ai-plugin.json`) untuk pengimporan satu klik di **ChatGPT Custom GPT Actions**.
- **OAuth 2.1 PKCE (`S256`) + Dynamic Client Registration:** Mendukung RFC 8414, RFC 9728, dan RFC 7591 yang menjembatani otorisasi asisten AI ke SSO Hub utama secara aman tanpa mengekspos kredensial pengguna, di samping dukungan kunci API mandiri ber-masa berlaku (SHA-256 hashed, maks. 90 hari, kuota maks. 5 kunci aktif per pengguna).
- **Perlindungan Super Admin & MCP Blacklist:** Akun `super_admin` **dilarang mutlak** membuat kunci atau mengakses jalur MCP (dijaga di kode aplikasi & `CHECK` constraint database). Super Admin juga memiliki fitur **MCP Blacklist** (`PUT /api/users/:id/mcp-blacklist`) yang secara atomik memblokir akses MCP pengguna beserta akun terhubung dan mencabut seluruh sesi/kunci aktifnya.

### 4. Integrasi S2S Hub (`RS256`), Ledger Keuangan, Escrow & Mediasi Komplain 💰
- **Protokol Server-to-Server (S2S) Anti-Manipulasi:**
  1. Saat pembeli memulai checkout di Hub, Hub meminta harga real-time ke `GET /api/products/internal/:id/price` menggunakan JWT asimetris **RS256** (`HUB_PUBLIC_KEY`) dan memperoleh `price_lock_token` (berlaku 90 menit).
  2. Setelah pembayaran lunas, Hub mencatat transaksi ke `POST /api/products/internal/:id/sale` secara idempoten berdasarkan `hub_transaction_id` lengkap dengan informasi `payment_method`.
- **Komisi Dinamis & Override Promosi Seller:** Mendukung konfigurasi potongan platform global (`admin_fee_config` dalam basis poin `fee_bps`, batas min/maks, biaya disbursement, dan transparansi biaya gateway Midtrans) serta kebijakan khusus/bebas komisi berjangka waktu per seller (`seller_fee_overrides`).
- **Escrow Masa Tunggu (*Holding Period*) & Konfirmasi Pesanan Selesai:**
  - Dana hasil penjualan ditahan sementara (`hold_until`) sebagai jaminan perlindungan pembeli sebelum berpindah ke **Saldo Aktif (*Withdrawable*)**.
  - Apabila pembeli menekan **"Pesanan Selesai"** di Hub (`POST /api/products/internal/order/complete`), dana dirilis seketika ke Saldo Aktif seller tanpa menunggu sisa masa penahanan.
- **Sistem Tiket Komplain & Mediasi Sengketa (`order_complaints`):**
  - Pembeli yang mengalami kendala berkas rusak/tidak sesuai dapat mengajukan komplain dari Hub (`POST /api/products/internal/order/complaint`), yang membekukan status pencairan transaksi terkait.
  - Seller dapat memberikan klarifikasi dan tautan berkas pengganti melalui `UI-Mitra` (`PUT /api/earnings/complaints/:id/respond`) yang tersinkronisasi balik ke Hub.
  - Super Admin memutus sengketa melalui `EarningsAdminPanel` (`PUT /api/earnings/admin/complaints/:id/resolve`): opsi **`refund`** membatalkan transaksi seller sekaligus mengkreditkan pengembalian dana ke Saldo Akun pembeli di Hub secara sinkron, sedangkan **`release`** menolak komplain dan mencairkan dana ke Saldo Aktif seller.

### 5. Mesin Dokumen Legal Ber-Revisi & SEO Anti-Kanibalisme 📜🔍
- **Legal Document Engine dengan Audit Trail UU PDP:** Rute publik `/tos` (otomatis menyajikan Syarat Penulis di `seo.asisten-guru.id` dan Syarat Mitra Seller di `mitra.asisten-guru.id`) serta `/privacy` dirender menjadi HTML statis responsif ber-cache KV. Super Admin dapat menyunting dokumen, menelusuri riwayat revisi, dan melakukan *rollback* ke versi terdahulu kapan saja.
- **Strategi SEO Anti-Kanibalisme Berlapis:**
  - Seluruh host infrastruktur internal (`*.asisten-guru.my.id`) menyematkan header `X-Robots-Tag: noindex, nofollow, noarchive` (kecuali jalur aset gambar `/api/media/*` agar gambar artikel dan produk tetap dapat diindeks oleh Google Images) serta diarahkan 301 oleh Edge Proxy ke domain resmi.
  - Permintaan `/blog/*` dan `/toko/*` pada domain portal kreator secara otomatis di-redirect **301** ke domain kanonikal `https://asisten-guru.id` agar otoritas peringkat pencarian terpusat 100% di Hub utama.
  - Menyediakan generator Sitemap XML bertingkat (`/sitemap.xml`, `/sitemap-posts-:page.xml`, `/sitemap-products-:page.xml`, `/sitemap-taxonomy.xml`) dan resolusi redirect 301 otomatis dari tabel `slug_history`.

---

## 🔌 Panduan Developer: Kontrak API & Integrasi Hub

> [!TIP]
> **Sumber Kebenaran Kontrak API (*Single Source of Truth*):**  
> Seluruh spesifikasi lengkap endpoint HTTP, skema otorisasi, batas *rate limit*, parameter query/body, serta kontrak integrasi dua arah dengan Hub (`asisten-guru.id`) didokumentasikan secara rinci di **[endpointdoc.md](./endpointdoc.md)** (salinan identik dipelihara di **[panduan/endpointdoc.md](./panduan/endpointdoc.md)** dan folder lokal `docs/endpointdoc.md`).  
> **Wajib bagi setiap developer:** Baca dokumen tersebut sebelum menambah rute, mengubah skema JSON, atau mengintegrasikan fitur frontend/S2S, lalu perbarui seluruh salinannya setiap kali ada perubahan kontrak API.

### Peta Ringkas Modul Endpoint Utama

| Kelompok Kontrak | Prefix / Jalur Rute | Skema Autentikasi | Konsumen Utama & Fungsi Inti |
| :--- | :--- | :--- | :--- |
| **Kontrak Publik & SSR Hub** | `GET /api/posts*`, `GET /api/products/public*`, `GET /api/users/store/:slug`, `GET /api/users/author/:id`, `GET /api/categories`, `GET /api/tags*`, `POST /api/products/public/track-event` | 🟢 Publik (KV Cache / `no-store` khusus harga produk) | Digunakan oleh SSR Hub (`asisten-guru.id`) untuk merender halaman `/blog/*`, `/toko/*`, dan etalase `/:store_slug` lengkap dengan resolusi redirect `301` (`is_redirect`) & URL media absolut. |
| **Kontrak S2S Transaksi & Unduhan (Hub → CMS3)** | `GET /api/products/internal/:id/price`<br/>`POST /api/products/internal/:id/sale`<br/>`POST /api/products/internal/:id/download` | 🔐 JWT Asimetris `RS256` (`HUB_PUBLIC_KEY`) | Penguncian harga checkout (`price_lock_token` TTL 7 hari), pencatatan penjualan idempoten ke ledger, *holding period* 5 hari kalender, & *streaming* biner berkas R2 berproteksi *snapshot*. |
| **Kontrak S2S Order, Review & Sengketa (Hub ↔ CMS3)** | `/api/products/internal-reviews*`<br/>`/api/products/internal/order/complete`<br/>`/api/products/internal/order/*complaint*` | 🔐 `S2S Bearer` (`S2S_INTERNAL_SECRET` / RS256) | Sinkronisasi ulasan pembeli terverifikasi, percepatan rilis saldo saat **"Pesanan Selesai"**, pembekuan dana saat komplain, serta sinkronisasi putusan `refund` (ke dompet pembeli Hub) atau `release`. |
| **Autentikasi, SSO Hub & Profil Kreator** | `/api/auth/*`, `/api/users/me*`, `/api/users/check-slug`, `/api/users/writer/*` | 🟢 Publik / 🔴 Bearer JWT CMS | Login email/sandi + Turnstile, rotasi cookie `refresh_token`, jembatan SSO PKCE Hub (`seo-60936` & `mitra-asisten-guru`), onboarding penulis/seller, *Vanity Slug*, & *Store Appearance Studio*. |
| **Editorial, Kurasi Produk & Ledger Keuangan** | `/api/posts/*`, `/api/products/*`, `/api/earnings/*`, `/api/media/*`, `/api/dashboard/*`, `/api/legal/*`, `/api/settings*` | 🔴 Login / 🛡️ RBAC / 👑 Super Admin | Manajemen artikel Klub 85+, revisi pasca-terbit *zero-downtime* (`post_revisions`), inspeksi arsip `.zip` kurasi produk, komisi dinamis & `fee-overrides`, penarikan dana, serta dokumen legal ber-revisi. |
| **AI Agent MCP & OAuth 2.1 PKCE Gateway** | `/mcp`, `/mcp/article/*`, `/mcp/product/*`, `/mcp/openapi.json`, `/.well-known/*`, `/api/mcp-oauth/*`, `/api/mcp-keys/*` | 🔑 Token `ag_writer_*` / `ag_seller_*` & OAuth 2.1 PKCE (`S256`) | Integrasi asisten AI (Claude, ChatGPT Custom Actions, Cursor) dengan isolasi domain penuh di `seo.asisten-guru.id/mcp` dan `mitra.asisten-guru.id/mcp` (Super Admin diblokir mutlak). |

---

## ⏱️ Otomasi Cron Worker & Kebijakan Retensi Data

Worker backend menjalankan penjadwalan otomatis setiap **15 menit** (`*/15 * * * *` pada `src/index.ts`):

| Jadwal Eksekusi | Tugas Otomatis | Deskripsi & Mekanisme Pengaman |
| :--- | :--- | :--- |
| **Setiap 15 Menit** | **S2S Payment Sync Queue** | Memicu `POST /api/payment/sync-queue` di Hub menggunakan `S2S_INTERNAL_SECRET` untuk memastikan tidak ada transaksi lunas yang tertunda pencatatannya ke ledger seller. |
| **Setiap 15 Menit** | **Hub Wallet Reconciler** | Memicu `POST /api/cron/reconcile-wallet` di Hub secara paralel untuk menjaga konsistensi mutasi saldo dompet pengguna dan pengembalian dana (*refund*). |
| **Harian (03:00 WIB / 20:00 UTC)** | **R2 Orphan Garbage Collector** | Dikunci menggunakan KV lock harian (`gc_marketplace_last_run_date`) agar hanya berjalan sekali sehari pada jam lengang untuk menghapus berkas produk & gambar artikel yatim (*orphan*) yang tidak lagi direferensikan oleh tabel aktif maupun draf revisi. |
| **Harian (03:00 WIB / 20:00 UTC)** | **Auto-Purge Token Kedaluwarsa** | Membersihkan baris kedaluwarsa secara batch pada `refresh_tokens`, `password_resets`, `oauth_states`, `api_keys`, dan `mcp_oauth_sessions` di `cms-db`. |
| **Harian (03:00 WIB / 20:00 UTC)** | **Retensi Log Sistem (`DB_LOGS`)** | Menghapus otomatis `wa_notification_logs` yang berusia **> 90 hari** dan `admin_audit_logs` yang berusia **> 180 hari** agar ukuran basis data log tetap ramping. |

---

## 📂 Struktur Direktori Terpadu

```text
CMS3/
├── src/                                  # CORE BACKEND API & MCP ENGINE (Cloudflare Workers)
│   ├── index.ts                          # Entry point, CORS ketat, CSP, BodyLimit, MCP Router & Cron
│   ├── types.ts                          # Definisi TypeScript Bindings (7x D1, KV, R2, Secrets) & JWT
│   ├── data/                             # Naskah bawaan dokumen legal (fallback seed)
│   │   ├── seller-privacy.ts             # Kebijakan Privasi Mitra
│   │   ├── seller-terms.ts               # Syarat & Ketentuan Mitra Seller
│   │   └── writer-terms.ts               # Syarat & Ketentuan Penulis Konten
│   ├── mcp/                              # Modul AI Agent Model Context Protocol (MCP)
│   │   ├── auth.ts                       # Verifikasi token ag_*, isolasi scope portal & domain masking
│   │   ├── handler.ts                    # Definisi MCP Tools & Resources (Penulis & Seller)
│   │   ├── keys-routes.ts                # CRUD API Keys MCP pengguna & skema panduan dinamis
│   │   └── oauth-routes.ts               # Server OAuth 2.1 PKCE (S256), DCR & SSO Hub Bridge
│   ├── middlewares/                      # Lapisan Middleware Keamanan
│   │   ├── auth.ts                       # Verifikasi JWT sesi, pencabutan token_version & RBAC
│   │   ├── error-handler.ts              # Penyaringan error teknis ke pesan ramah pengguna
│   │   └── rate-limit.ts                 # Pembatas laju request berbasis IP/fingerprint & KV
│   ├── routes/                           # Modul Rute REST API
│   │   ├── auth.ts                       # Login, rotasi refresh token, SSO Hub, reset password
│   │   ├── users.ts                      # Profil, avatar/cover, kurasi penulis & seller, MCP blacklist
│   │   ├── posts.ts                      # Artikel, pencarian FTS5, keyset paging, revisi zero-downtime
│   │   ├── products.ts                   # Katalog publik, S2S Hub (price/sale/download/complaint), kurasi
│   │   ├── earnings.ts                   # Ringkasan saldo, fee dinamis, penarikan dana, mediasi komplain
│   │   ├── categories.ts                 # Manajemen kategori artikel (hierarkis) & produk (datar)
│   │   ├── tags.ts                       # Manajemen tag artikel
│   │   ├── media.ts                      # Unggah & penyajian media R2 (validasi magic bytes)
│   │   ├── dashboard.ts                  # Statistik redaksi, trafik toko & conversion funnel (Dual-Read)
│   │   ├── trends.ts                     # Saran topik & kata kunci tren untuk penulis
│   │   ├── legal.ts                      # CRUD dokumen legal, riwayat revisi, rollback & HTML renderer
│   │   ├── settings.ts                   # Pengaturan situs global & template kustom WhatsApp
│   │   └── seo.ts                        # Generator Sitemap XML bertingkat & robots.txt
│   ├── services/                         # Layanan Bisnis Inti
│   │   ├── seo-geo-engine.ts             # Mesin penilaian skor SEO & GEO (Standar Klub 85+) & SOP
│   │   └── notification.ts               # Pengiriman notifikasi WhatsApp otomatis & pencatatan log
│   └── utils/                            # Utilitas Keamanan, Parser & Helper
│       ├── client-ip.ts                  # Resolusi IP klien akurat di balik reverse proxy
│       ├── content-guard.ts              # Validasi tautan eksternal, LSI & keamanan konten HTML
│       ├── garbage-collector.ts          # Pembersih berkas orphan R2 harian (produk & artikel)
│       ├── hash.ts                       # Hashing password (bcrypt) & token SHA-256
│       ├── hub-jwt.ts                    # Verifikasi tanda tangan asimetris RS256 dari Hub
│       ├── jwt.ts                        # Penerbitan & verifikasi JWT sesi internal CMS
│       ├── legal-html-template.ts        # Template HTML dokumen legal ramah mesin pencari
│       ├── magic-bytes.ts                # Inspeksi header biner berkas gambar & dokumen
│       ├── malware-scanner.ts            # Pemindaian payload berbahaya sebelum masuk ke R2
│       ├── markdown-to-html.ts           # Konversi & sanitasi konten Markdown ke HTML bersih
│       ├── pagination.ts                 # Helper paginasi kursor (keyset) & batas aman query
│       ├── products-db.ts                # Helper resolusi koneksi database produk (DB_PRODUCTS)
│       ├── rbac.ts                       # Evaluasi peran, izin granular & validasi akses portal
│       ├── slug.ts                       # Normalisasi slug URL, cek kata terlarang & keunikan
│       ├── traffic-parser.ts             # Klasifikasi sumber trafik & jenis perangkat pengunjung
│       ├── turnstile.ts                  # Verifikasi token anti-bot Cloudflare Turnstile
│       ├── url.ts                        # Normalisasi URL media relatif/absolut & whitelist host
│       └── zip-parser.ts                 # Inspeksi isi arsip .zip produk digital (anti-zip-bomb/exe)
├── UI/                                   # STUDIO PENULIS, REDAKSI & ADMIN CMS (React 19 + Vite)
│   ├── src/components/                   # Editor artikel Klub 85+, kurasi revisi/produk/mitra, panel payout, AI MCP tab
│   └── package.json                      # Dev server lokal di port 3000
├── UI-Mitra/                             # PORTAL MITRA KREATOR & SELLER (React 19 + Vite)
│   ├── src/components/                   # Dashboard finansial, Store Appearance Studio, editor produk, komplain, AI MCP tab
│   ├── README.md                         # Dokumentasi arsitektur Portal Mitra & Store Appearance Studio
│   └── package.json                      # Dev server lokal di port 3001 (127.0.0.1)
├── worker-seo-asisten-guru/              # EDGE REVERSE PROXY: seo.asisten-guru.id
│   ├── src/index.ts                      # Domain masking, Host-Only cookie rewrite, legal cache & SEO guard
│   └── wrangler.jsonc                    # Konfigurasi route custom domain seo.asisten-guru.id
├── worker-mitra-asisten-guru/            # EDGE REVERSE PROXY: mitra.asisten-guru.id
│   ├── src/index.ts                      # Domain masking, Host-Only cookie rewrite, legal cache & SPA fallback
│   └── wrangler.jsonc                    # Konfigurasi route custom domain mitra.asisten-guru.id
├── migrasi/                              # SKEMA & RIWAYAT MIGRASI ADITIF CLOUDFLARE D1
│   ├── schema.sql                        # Skema dasar awal
│   └── migration_*.sql                   # Skrip migrasi inkremental lintas 7 database D1
├── docs/                                 # Dokumentasi arsitektur & kontrak API (termasuk docs/endpointdoc.md)
├── panduan/                              # Panduan integrasi frontend, Turnstile, WAF & salinan endpointdoc.md
├── graphify-out/                         # Peta Knowledge Graph kode & relasi arsitektur (/graphify)
├── endpointdoc.md                        # Referensi utama seluruh kontrak REST API, S2S Hub & MCP
├── Agents.md                             # Protokol wajib operasional & keamanan pengembangan
├── wrangler.jsonc                        # Konfigurasi utama Cloudflare Worker Backend (CMS3)
└── pnpm-workspace.yaml                   # Definisi 5 paket monorepo
```

---

## 🛠️ Panduan Pengembangan Lokal (Local Development)

### Prasyarat
- **Node.js** versi `20+`
- **pnpm** (direkomendasikan untuk workspace monorepo) atau `npm`
- **Cloudflare Wrangler CLI** (`npx wrangler --version`)

### 1. Menyiapkan & Menjalankan Core Backend (`CMS3`)
1. Salin templat variabel lingkungan lokal:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
2. Sesuaikan nilai lokal di `.dev.vars` (**file ini sudah masuk `.gitignore` dan dilarang keras di-commit**):
   ```env
   JWT_SECRET="ganti-dengan-secret-lokal-acak-minimal-32-karakter"
   SUPER_ADMIN_EMAIL="admin@example.com"
   SUPER_ADMIN_PASSWORD_HASH="$2a$10$contoh.hash.bcrypt.ganti.dengan.hash.lokal"
   FRONTEND_URL="http://localhost:3000"
   HUB_URL="https://asisten-guru.id"
   ALLOWED_ORIGINS="http://localhost:3000,http://127.0.0.1:3001,http://localhost:3001,http://localhost:5173,http://localhost:8787"
   TURNSTILE_SECRET="1x0000000000000000000000000000000AA"
   TURNSTILE_HOSTNAMES="localhost"
   S2S_INTERNAL_SECRET="ganti-dengan-secret-s2s-lokal-minimal-32-karakter"
   ```
3. Inisialisasi skema SQLite D1 lokal pada simulator Wrangler:
   ```bash
   npx wrangler d1 execute cms-db --local --file=./migrasi/schema.sql
   npx wrangler d1 execute cms_asisten_guru --local --file=./migrasi/migration_posts_db_init.sql
   npx wrangler d1 execute cms_asisten_guru --local --file=./migrasi/migration_post_revisions_workflow.sql
   npx wrangler d1 execute cms-products-db --local --file=./migrasi/migration_products_db_init.sql
   npx wrangler d1 execute cms-media-db --local --file=./migrasi/schema_media_db.sql
   npx wrangler d1 execute cms-analytics-db --local --file=./migrasi/migration_analytics_db_init.sql
   npx wrangler d1 execute cms-logs-db --local --file=./migrasi/migration_logs_db_init.sql
   ```
4. Jalankan server backend lokal:
   ```bash
   npm run dev
   ```
   *(Backend berjalan di `http://localhost:8787`)*

### 2. Menjalankan Aplikasi Antarmuka (`UI` & `UI-Mitra`)
Buka terminal terpisah untuk menjalankan masing-masing SPA:

```bash
# Terminal 2 — Studio Penulis, Redaksi & Admin CMS
cd UI
npm install
npm run dev
# Aktif di http://localhost:3000
```

```bash
# Terminal 3 — Portal Mitra Kreator & Seller
cd UI-Mitra
npm install
npm run dev
# Aktif di http://127.0.0.1:3001
```

---

## 🚢 Panduan Deployment Produksi (Zero-Downtime)

> [!CAUTION]
> **SISTEM INI BERSIFAT LIVE (PRODUCTION) DENGAN PENGGUNA AKTIF.**
> - Seluruh perubahan skema database **wajib bersifat aditif & backward-compatible** (dilarang menjalankan `DROP TABLE` / `DROP COLUMN` pada tabel aktif tanpa tahapan migrasi aman).
> - **Jangan pernah** menyimpan secret produksi di dalam `wrangler.jsonc` atau kode sumber karena repositori ini bersifat publik.

### 1. Konfigurasi Secret Produksi (Hanya via Wrangler Secret)
```bash
npx wrangler secret put JWT_SECRET
npx wrangler secret put SUPER_ADMIN_EMAIL
npx wrangler secret put SUPER_ADMIN_PASSWORD_HASH
npx wrangler secret put HUB_PUBLIC_KEY
npx wrangler secret put S2S_INTERNAL_SECRET
npx wrangler secret put TURNSTILE_SECRET
npx wrangler secret put BREVO_API_KEY
npx wrangler secret put WA_GATEWAY_URL
npx wrangler secret put WA_GATEWAY_KEY
```

### 2. Deploy Core Backend Worker (`cms3`)
```bash
# 1. Jalankan migrasi aditif pada binding database D1 yang relevan (jika ada skema baru)
npx wrangler d1 execute <nama_database_d1> --remote --file=./migrasi/<nama_migrasi>.sql

# 2. Deploy Worker terkompilasi & terminifikasi ke Edge
npm run deploy
```

### 3. Deploy Aplikasi Antarmuka (`UI` & `UI-Mitra`)
```bash
# Deploy Studio Penulis, Redaksi & Admin CMS
cd UI
npm run build
npx wrangler pages deploy dist --project-name cms-ui

# Deploy Portal Mitra Kreator & Seller
cd ../UI-Mitra
npm run build
npx wrangler pages deploy dist --project-name ui-mitra
```

### 4. Deploy Edge Reverse Proxies (`seo` & `mitra`)
```bash
# Deploy Reverse Proxy Studio SEO & Admin (seo.asisten-guru.id)
cd worker-seo-asisten-guru
npx wrangler deploy

# Deploy Reverse Proxy Portal Mitra (mitra.asisten-guru.id)
cd ../worker-mitra-asisten-guru
npx wrangler deploy
```

---

## 🔒 Standar Keamanan, Kepatuhan & Dokumentasi Terkait

### Prinsip Keamanan Berlapis
- **Public Open-Source Hygiene:** Seluruh kredensial, private key, file `.env` / `.dev.vars`, dan sertifikat `.pem` diisolasi ketat dari Git.
- **Anti-Static Token & Session Revocation:** Semua sesi menggunakan token unik ber-masa kedaluwarsa dengan rotasi `refresh_token` HTTP-only dan pencabutan sesi instan lintas perangkat melalui `token_version`.
- **Strict Anti-IDOR & Real-Time DB Verification:** Setiap pembacaan/perubahan data privat, saldo penghasilan, status kurasi penulis/seller, maupun kunci MCP memverifikasi kepemilikan `user.id` secara real-time ke database.
- **Tiered Payload Limiter & Input Sanitization:** Pembatasan ukuran body bertingkat (`2MB` JSON umum, `5MB` gambar profil/etalase, `10MB` media artikel, `16MB` payload MCP, `55MB` berkas produk), kueri SQL terikat parameter (`?`), sanitasi HTML `DOMPurify`, dan inspeksi *magic bytes* berkas.
- **Error Masking Ramah Pengguna:** Detail infrastruktur internal dan pesan error teknis database/runtime tidak pernah dikirimkan ke klien.

### Dokumentasi Referensi di Repositori Ini
- 📘 **[endpointdoc.md](./endpointdoc.md)** *(salinan identik di [panduan/endpointdoc.md](./panduan/endpointdoc.md) & `docs/endpointdoc.md`)* — Panduan utama developer yang memuat spesifikasi lengkap seluruh kontrak REST API, integrasi dua arah S2S Hub (`asisten-guru.id`), endpoint OAuth 2.1 PKCE, dan AI Agent MCP beserta level proteksi dan batas *rate limit*-nya.
- 🎨 **[UI-Mitra/README.md](./UI-Mitra/README.md)** — Dokumentasi mendalam arsitektur Portal Mitra, *Seller Vanity Slug*, dan *Store Appearance Studio*.
- 🛡️ **[Agents.md](./Agents.md)** — Aturan arsitektur, keamanan produksi *zero-downtime*, dan panduan kerja wajib bagi pengembang maupun AI Coding Agent.

---

## 📄 Lisensi

Proyek ini dirilis di bawah lisensi **[MIT License](./LICENSE)**.  
Dikembangkan dengan dedikasi untuk memberdayakan guru, penulis edukasi, dan kreator pembelajaran digital di Indonesia.
