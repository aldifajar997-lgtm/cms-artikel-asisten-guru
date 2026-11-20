# Dokumentasi Endpoint API Backend (CMS)

> **Sumber kebenaran:** dokumen ini disinkronkan langsung dari kode `src/routes/*.ts` dan `src/index.ts` (terakhir: 2026-10-03).
> Salinan identik disimpan di `CMS3/endpointdoc.md`, `CMS3/docs/endpointdoc.md`, dan `asisten-guru hub/doc/endpointdoc.md`. Jika mengubah endpoint, perbarui ketiganya.

**Legenda Proteksi**
| Ikon | Arti |
| :--- | :--- |
| 🟢 **Publik** | Tanpa login. |
| 🔴 **Butuh Login** | Wajib `Authorization: Bearer <access_token>` CMS. |
| 🛡️ **Izin Khusus** | Login + permission tertentu (disebutkan di kolom keterangan). |
| 👑 **Super Admin** | Login + peran Super Admin. |
| 🔐 **S2S (Hub)** | Server-to-server dari Hub, JWT RS256 yang ditandatangani kunci privat Hub. |

Semua pesan error ke klien menggunakan bahasa yang ramah pengguna; detail teknis tidak pernah dikirim ke frontend.

---

## 🩺 Health Check
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/api/health` | `GET` | 🟢 Publik | Cek kesehatan layanan & database. `200 {status:"ok"}` atau `503 {status:"degraded"}`. |

---

## 🔑 Autentikasi (`/api/auth`)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/login` | `POST` | 🟢 Publik | Email + password → `access_token`, `refresh_token` di cookie HTTP-only. Rate limit 5/menit, proteksi *timing attack*. |
| `/refresh` | `POST` | 🟢 Publik | Tukar cookie `refresh_token` → `access_token` baru (*token rotation*). Rate limit 5/menit. |
| `/logout` | `POST` | 🔴 Login | Mencabut access token aktif & menghapus refresh token + cookie. |
| `/forgot-password` | `POST` | 🟢 Publik | Kirim email reset password. Rate limit 3/jam. |
| `/reset-password` | `POST` | 🟢 Publik | Set password baru dengan token reset (berlaku terbatas). Rate limit 5/jam. |

---

## 👤 Profil & Pengguna (`/api/users`)

### Publik
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/author/:id` | `GET` | 🟢 Publik | Profil publik penulis/seller aktif: `id, name, avatar_url, cover_url, bio, portfolio_url, primary_niche, social_*`. Email & target pribadi **tidak** diekspos. Rate limit 500/menit. |

### Profil Sendiri (Anti-IDOR — selalu memakai `user.id` dari token)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/me` | `GET` | 🔴 Login | Data profil lengkap termasuk `cover_url`, target SEO, dan sosial media. |
| `/me` | `PUT` | 🔴 Login | Update profil (whitelist field). `avatar_url`/`cover_url`: **tidak dikirim = dipertahankan**, `""`/`null` = dihapus (file lama ikut dibersihkan). URL absolut otomatis dinormalisasi ke relatif. Rate limit 10/menit. |
| `/me/password` | `PUT` | 🔴 Login | Ganti password (wajib password lama). Mengakhiri sesi di perangkat lain seketika via inkrementasi `token_version` (Token Revocation List). Tidak berlaku untuk Super Admin. Rate limit 5/jam. |
| `/me/avatar` | `POST` | 🔴 Login | Upload avatar (`multipart`, field `avatar`). Maks 2MB, JPG/PNG/WEBP (validasi *magic bytes*). Response: `{ avatar_url }`. Rate limit 5/menit. |
| `/me/cover` | `POST` | 🔴 Login | **Baru.** Upload foto sampul etalase seller (`multipart`, field `cover`). Maks 3MB, JPG/PNG/WEBP. File lama otomatis dihapus. Response: `{ cover_url }` (relatif, `/api/media/covers/...`). Rate limit 5/menit. |

### Administratif
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/` | `GET` | 👑 Super Admin | Daftar pengguna + role (paginasi `limit`/`offset`, maks 100). |
| `/` | `POST` | 👑 Super Admin | Undang pengguna baru / kirim ulang undangan (email berisi link setup password 24 jam). Rate limit 10/menit. |
| `/:id/status` | `PUT` | 👑 Super Admin | Aktif/nonaktifkan user. Nonaktif → semua sesi dicabut. |
| `/:id/role` | `PUT` | 👑 Super Admin | Set satu/banyak role (`role_id` atau `role_ids`). Role Super Admin tidak bisa di-assign. |
| `/:id/reset-password` | `PUT` | 👑 Super Admin | Force reset password user (bukan Super Admin sistem). Semua sesi user dicabut. |
| `/roles/list` | `GET` | 👑 Super Admin | Daftar role untuk dropdown. |
| `/:id` | `DELETE` | 👑 Super Admin | Hapus user permanen beserta file avatar **dan foto sampul**. |
| `/sellers` | `GET` | 👑 Super Admin | Daftar seluruh calon/mitra seller (`?status=pending\|approved\|rejected\|suspended`). |
| `/sellers/pending` | `GET` | 👑 Super Admin | Daftar calon mitra yang menunggu verifikasi admin. |
| `/sellers/:id/approve` | `PUT` | 👑 Super Admin | **Diperbarui.** Setujui pendaftaran seller. Mendukung `custom_message` kustom dan mengembalikan payload `wa_notification` serta auto-dispatch WhatsApp gratis di background. Rate limit 30/menit. |
| `/sellers/:id/reject` | `PUT` | 👑 Super Admin | **Diperbarui.** Tolak pendaftaran seller (`{ reason, custom_message? }`). Mengembalikan `wa_notification`. Rate limit 30/menit. |
| `/sellers/:id/suspend` | `PUT` | 👑 Super Admin | Bekukan status seller, cabut sesi login, dan arsipkan seluruh produknya dari etalase. |

---

## 📝 Artikel (`/api/posts`)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/` | `GET` | 🟢 Publik | Daftar artikel `published`. Query: `q`, `category_id`, `author_id`, `sort` (`newest`/`oldest`/`popular`), `cursor`, `limit` (≤50), `offset`. |
| `/:slug` | `GET` | 🟢 Publik | Detail artikel berdasarkan slug. |
| `/:slug/view` | `POST` | 🟢 Publik | Tambah view count (rate limit 1/menit per slug per IP). |
| `/preview/:identifier` | `GET` | 🟢 Publik + token | Preview draft maupun draf pembaruan pasca-terbit, wajib `?token=` (berlaku 15 menit). |
| `/admin/stats` | `GET` | 🛡️ `view_dashboard` | Statistik artikel milik user termasuk antrean kurasi & permintaan pembaruan artikel terbit (`pending_revision_count`, `requested_revision_count`). |
| `/admin/preview-token/:id` | `GET` | 🛡️ `edit_post` | Generate token preview (opsional `?revision=1` untuk pratinjau draf pembaruan pasca-terbit). |
| `/admin/all` | `GET` | 🛡️ `view_dashboard` | Daftar artikel + metadata revisi aktif (`active_revision_*`). Mendukung filter `?status=has_revision\|pending_review\|revision\|published\|draft`. |
| `/admin/:id` | `GET` | 🛡️ `edit_post` | Detail artikel + tags + `active_revision` + `revision_history` (5 riwayat terakhir) untuk editor. |
| `/` | `POST` | 🛡️ `create_post` | Buat artikel (sanitasi XSS). Penulis dilarang langsung menerbitkan (`published`). |
| `/:id` | `PUT` | 🛡️ `edit_post` | Edit artikel (hanya pemilik kecuali Editor/Admin/Super Admin). Dilengkapi OCC `version`. |
| `/:id/revision` | `GET` | 🛡️ `edit_post` | **Baru.** Ambil draf pembaruan aktif & 5 riwayat revisi pasca-terbit untuk satu artikel (Anti-IDOR; Editor tidak dapat melihat draf pribadi penulis yang belum diajukan). |
| `/:id/revision` | `PUT` | 🛡️ `edit_post` | **Baru.** Buat/perbarui/ajukan draf pembaruan pada artikel `published` secara *zero-downtime* (`status`: `draft` \| `pending_review` \| `revision_requested`). Artikel publik tetap tayang. Anti-IDOR, sanitasi XSS, OCC `version`. Rate limit 30/menit. |
| `/:id/revision/withdraw` | `POST` | 🛡️ `edit_post` | **Baru.** Penulis (pemilik) menarik pengajuan pembaruan kembali ke draf (`action: 'to_draft'`) atau membuang draf pembaruan buatan sendiri (`action: 'discard'`; diblokir jika permintaan berasal dari Redaksi). Rate limit 30/menit. |
| `/:id/revision/request` | `POST` | 🛡️ Editor / Admin / Super Admin | **Baru.** Kirim instruksi permintaan pembaruan artikel terbit ke penulis (`{ editor_notes }`) tanpa menurunkan artikel dari publik (*zero-downtime*). Rate limit 30/menit. |
| `/:id/revision/approve` | `POST` | 🛡️ Editor / Admin / Super Admin | **Baru.** Setujui & terbitkan draf pembaruan secara atomik ke artikel live (mempertahankan `published_at`, mencatat 301 `slug_history` bila slug berubah, membersihkan media orphan, dan menginvalidasi cache KV). Rate limit 30/menit. |
| `/:id/revision/reject` | `POST` | 🛡️ Editor / Admin / Super Admin | **Baru.** Tolak/batalkan usulan pembaruan (`{ editor_notes? }`); artikel live tetap utuh dan media khusus draf yang ditolak dibersihkan. Rate limit 30/menit. |
| `/:id/unpublish-revision` | `POST` | 🛡️ Editor / Admin / Super Admin | **Baru (Darurat).** Tarik artikel `published` dari publikasi sementara ke status `revision` dengan catatan wajib (`{ curation_notes }`) dan segera invalidasi cache publik. Rate limit 20/menit. |
| `/:id` | `DELETE` | 🛡️ `delete_post` | Hapus artikel beserta tag, draf revisi, dan berkas media orphan terkait. |

---

## 📂 Kategori & Tag (`/api/categories`, `/api/tags`)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/api/categories` | `GET` | 🟢 Publik | Daftar kategori + `article_count` & `product_count`. Filter `?type=article\|product`. |
| `/api/categories` | `POST` | 🛡️ `manage_taxonomy` | Buat kategori (`article` hierarkis / `product` datar). |
| `/api/categories/:id` | `PUT` | 🛡️ `manage_taxonomy` | Update kategori. Tipe tidak bisa diubah bila sudah dipakai konten. |
| `/api/categories/:id` | `DELETE` | 🛡️ `manage_taxonomy` | Hapus kategori; relasi di artikel/produk di-*null*-kan, sub-kategori dilepas. |
| `/api/tags` | `GET` | 🟢 Publik | Daftar tag. |
| `/api/tags/:slug` | `GET` | 🟢 Publik | **Belum terdokumentasi sebelumnya.** Detail satu tag berdasarkan slug. |
| `/api/tags` | `POST` | 🛡️ `manage_taxonomy` | Buat tag. |
| `/api/tags/:id` | `PUT` | 🛡️ `manage_taxonomy` | Update tag. |
| `/api/tags/:id` | `DELETE` | 🛡️ `manage_taxonomy` | Hapus tag. |

---

## 🛍️ Produk Digital & Integrasi Hub (`/api/products`)

### Publik (Katalog — dipakai Hub)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/public` | `GET` | 🟢 Publik | Daftar produk `published`. Query: `search`, `category_id`, `category_slug`, **`seller_id`** (etalase seller), `limit` (≤50), `offset`. Response: `{ data, limit, offset, total }`. Tiap item memuat `seller_id`, `seller_name`, **`seller_avatar_url`, `seller_cover_url` (URL absolut)**, serta `cover_image_url` & `detail_image_*_url`. |
| `/public/:slug` | `GET` | 🟢 Publik | Detail produk + info seller (sama seperti di atas). `no-store` agar harga selalu real-time. Bila slug lama: `{ is_redirect: true, new_slug }`. |
| `/public/:slug/view` | `POST` | 🟢 Publik | Tambah view count (rate limit 1/menit per slug). |
| `/public/:slug/reviews` | `GET` | 🟢 Publik | **Belum terdokumentasi sebelumnya.** 50 ulasan terbaru: `{ success, reviews: [{id, rating, comment, created_at, user_id}] }`. `user_id` = ID akun Hub (nama diperkaya oleh Hub). |

### Internal (Server-to-Server Hub)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/internal/:id/price` | `GET` | 🔐 S2S (`type: price_check`) | Harga real-time + `price_lock_token` (berlaku 90 menit). `product_id` di JWT wajib = `:id`. |
| `/internal/:id/sale` | `POST` | 🔐 S2S (`type: sale_trigger`) | Catat penjualan ke ledger. Wajib: `hub_transaction_id`, `gross_amount` (harus = harga terkunci), `price_lock_token`, `paid_at` (≤7 hari lalu). Opsional: `payment_method` (metode bayar dari Midtrans/Wallet). Idempoten per `hub_transaction_id` (72 jam). |
| `/internal/:id/download` | `POST` | 🔐 S2S (`type: download_request`) | Stream file produk dengan `Content-Disposition`. Rate limit 5000/menit. |
| `/internal-reviews` | `POST` | 🔐 S2S (Bearer kunci Hub) | **Belum terdokumentasi sebelumnya.** Simpan/ubah ulasan `{productId, accountId, rating 1-5, comment ≤500}`; agregat rating produk diperbarui atomik. Verifikasi pembelian dilakukan di Hub. |
| `/internal-reviews/my` | `GET` | 🔐 S2S (Bearer kunci Hub) | **Belum terdokumentasi sebelumnya.** Ulasan milik akun tertentu: `?productId=&accountId=`. |
| `/internal/order/complete` | `POST` | 🔐 S2S (JWT RS256 / Secret S2S) | **Baru.** Konfirmasi pesanan selesai oleh pembeli (`{ hub_transaction_id, buyer_hub_id? }`). Mempercepat rilis dana dari "Saldo Tertahan" langsung ke "Saldo Aktif" seller seketika tanpa menunggu sisa 3 hari. Rate limit 200/menit. |
| `/internal/order/complaint` | `POST` | 🔐 S2S (JWT RS256 / Secret S2S) | **Baru.** Tiket komplain pembeli (`{ hub_transaction_id, buyer_hub_id, category, reason, evidence_urls? }`). Membekukan transaksi (`dispute_status = 'complained'`) dan menahan dana seller untuk verifikasi/investigasi. Rate limit 100/menit. |
| `/internal/order/complaint/resolve` | `POST` | 🔐 S2S (JWT RS256 / Secret S2S) | **Baru.** Selesaikan sengketa order dari Hub (`{ hub_transaction_id, action: 'refund' \| 'release', admin_notes? }`). `refund` = batalkan transaksi seller; `release` = tolak komplain & rilis dana ke Saldo Aktif seller. Rate limit 100/menit. |
| `/internal/order/:hub_transaction_id/complaint` | `GET` | 🔐 S2S (JWT RS256 / Secret S2S) | **Baru.** Ambil detail komplain & tanggapan terbaru dari seller di CMS untuk sinkronisasi Hub. Rate limit 200/menit. |

### Administratif (CMS)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/upload-file` | `POST` | 🛡️ `upload_media` | Upload file produk (.zip/.rar/.pdf, maks 50MB, *magic bytes*, streaming). Rate limit 5/menit. |
| `/admin/all` | `GET` | 🛡️ `view_dashboard` | Daftar produk (pemilik saja kecuali Super Admin / `edit_any_product`). |
| `/admin/:id` | `GET` | 🛡️ `edit_product` | Detail produk untuk editor. |
| `/admin/:id/reviews` | `GET` | 🛡️ `edit_product` | **Baru.** Ulasan & rating pembeli khusus produk tertentu (pemilik produk atau admin). Paginasi `limit` & `offset`. |
| `/` | `POST` | 🛡️ `create_product` | Buat produk + snapshot harga awal. Kategori wajib bertipe `product`. |
| `/:id/cancel-review` | `POST` | 🔴 Login (Seller) | **Baru.** Batalkan pengajuan kurasi produk; status kembali ke `draft` untuk diedit ulang. Anti-IDOR: hanya pemilik produk atau Super Admin. Rate limit 30/menit. |
| `/:id` | `PUT` | 🛡️ `edit_product` | Edit produk; file lama dibersihkan bila diganti; riwayat harga dicatat bila berubah; produk `published` tidak bisa kembali ke `draft`; produk `archived` tidak bisa diedit. |
| `/admin/:id/approve` | `PUT` | 🛡️ Admin / Super Admin | **Diperbarui.** Setujui & terbitkan produk. Mendukung `custom_message` kustom dan mengembalikan payload `wa_notification` serta auto-dispatch WhatsApp gratis di background. Rate limit 30/menit. |
| `/admin/:id/request-revision` | `PUT` | 🛡️ Admin / Super Admin | **Diperbarui.** Minta revisi produk ke seller. Mendukung `review_notes` & `custom_message` kustom serta mengembalikan `wa_notification`. Rate limit 30/menit. |
| `/:id/archive` | `PUT` | 🛡️ `edit_product` | **Belum terdokumentasi sebelumnya.** Arsipkan produk (disembunyikan dari etalase, pembeli lama tetap bisa unduh). |
| `/:id` | `DELETE` | 🛡️ `delete_product` | Draft → hapus total; published → diarsipkan (*soft delete*). |

---

## 💰 Pendapatan Seller & Payout (`/api/earnings`) — *seluruhnya belum terdokumentasi sebelumnya*
Semua endpoint wajib login; data seller selalu difilter dengan `user.id` dari token.

| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/summary` | `GET` | 🔴 Login | Ringkasan pendapatan seller (gross, potongan admin, net, saldo). Rate limit 30/menit. |
| `/transactions` | `GET` | 🔴 Login | Riwayat transaksi penjualan seller (paginasi). Memuat field `payment_method` (metode pembayaran pembeli). |
| `/products` | `GET` | 🔴 Login | Performa pendapatan per produk milik seller. |
| `/price-history/:product_id` | `GET` | 🔴 Login | Riwayat harga satu produk (hanya pemilik produk / admin). |
| `/withdrawals` | `GET` | 🔴 Login | Riwayat pengajuan penarikan dana seller. |
| `/withdrawals` | `POST` | 🔴 Login | Ajukan penarikan dana. Rate limit 5/menit. |
| `/admin/overview` | `GET` | 🛡️ `view_dashboard` (admin) | Ringkasan pendapatan seluruh platform. |
| `/admin/payout/:transaction_id` | `PUT` | 🛡️ `view_dashboard` (admin) | Update status payout satu transaksi. |
| `/admin/fee-config` | `GET` | 🛡️ `view_dashboard` (admin) | Riwayat konfigurasi potongan admin. |
| `/admin/fee-config` | `POST` | 🛡️ `view_dashboard` (admin) | Tetapkan konfigurasi potongan baru (`fee_bps`, `min_fee`, `max_fee`, `effective_from`). Rate limit 5/menit. |
| `/admin/withdrawals` | `GET` | 🛡️ `view_dashboard` (admin) | Daftar seluruh pengajuan penarikan. |
| `/admin/withdrawals/:id` | `PUT` | 🛡️ `view_dashboard` (admin) | Setujui/tolak/tandai selesai pengajuan penarikan. |
| `/complaints` | `GET` | 🔴 Login (Seller) | **Baru.** Daftar tiket komplain pembeli atas produk seller yang login (`?status=&limit=&offset=`). |
| `/complaints/:id/respond` | `PUT` | 🔴 Login (Seller) | **Baru.** Kirim tanggapan/klarifikasi seller & tautan perbaikan file (`{ seller_response, seller_replacement_url? }`). Sinkron S2S ke Hub. Rate limit 10/menit. |
| `/admin/complaints` | `GET` | 🛡️ Super Admin | **Baru.** Seluruh komplain pembeli di platform untuk investigasi & mediasi (`?status=&limit=&offset=`). |
| `/admin/complaints/:id/resolve` | `PUT` | 🛡️ Super Admin | **Baru.** Putusan penyelesaian komplain (`{ action: 'refund' \| 'release', admin_notes? }`). `refund` mendebit transaksi seller & mengkreditkan Saldo Akun pembeli di Hub secara sinkron atomik; `release` menolak komplain & merilis dana ke Saldo Aktif seller. Rate limit 20/menit. |

---

## 🖼️ Media (`/api/media`)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/:r2_key` | `GET` | 🟢 Publik | Ambil file gambar konten/produk. Cache 1 tahun. |
| `/avatars/:r2_key` | `GET` | 🟢 Publik | Ambil gambar avatar. |
| `/covers/:r2_key` | `GET` | 🟢 Publik | **Baru.** Ambil foto sampul seller (nilai `cover_url`). |
| `/` | `POST` | 🛡️ `upload_media` | Upload gambar editor (`type`: `content` 3MB / `avatar` 2MB / `featured` 2MB). |
| `/:id` | `DELETE` | 🛡️ `delete_media` | Hapus media (pemilik / `delete_any_media` / Super Admin); referensi di artikel & produk di-*null*-kan. |

---

## ⚙️ Pengaturan Situs (`/api/settings`)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/` | `GET` | 🟢 Publik | Konfigurasi situs publik (nama, meta, logo, dll). |
| `/all` | `GET` | 🛡️ `manage_settings` | **Baru.** Konfigurasi lengkap situs termasuk seluruh template notifikasi WhatsApp yang digabung otomatis dengan nilai baku (*default merge*). Rate limit 30/menit. |
| `/` | `PUT` | 🛡️ `manage_settings` | Update konfigurasi situs dan template WhatsApp kustom. |

---

## 📈 Dashboard, Analitik Toko & Log Sistem (`DB_ANALYTICS` & `DB_LOGS` Multi-Binding)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/api/dashboard/stats` | `GET` | 🛡️ `view_dashboard` | Total artikel, pengguna, media, serta metrik analitik trafik toko (Dual-Read `DB` + `DB_ANALYTICS`). Rate limit 20/menit. |
| `/api/dashboard/analytics/traffic` | `GET` | 🔴 Login | Statistik trafik etalase & produk (`store_view`, `product_view`, `checkout_intent`), rincian sumber trafik, dan perangkat via *Federated Dual-Read* (`DB` + `DB_ANALYTICS`). Rate limit 30/menit. |
| `/api/dashboard/analytics/funnel` | `GET` | 🔴 Login | Analitik corong konversi belanja toko mitra (tayangan hingga transaksi riil) via *Federated Dual-Read* (`DB` + `DB_ANALYTICS`). Rate limit 30/menit. |
| `/api/products/track-event` | `POST` | 🟢 Publik | Pencatatan event tayangan & intensi beli dari Hub (`store_view`, `product_view`, `checkout_intent`) ke database terisolasi `DB_ANALYTICS` (`cms-analytics-db`) dengan fallback otomatis ke `DB` utama. Rate limit 120/menit. |
| `/api/posts/:slug` & `/api/products/public/:slug` | `GET` | 🟢 Publik | Resolusi 301 Redirect otomatis untuk perubahan slug SEO via *Federated Dual-Read* (`DB_LOGS` + `DB` utama). |
| `/api/trends/suggest` | `GET` | 🔴 Login | **Belum terdokumentasi sebelumnya.** Saran topik/keyword tren untuk penulis. |

---

## 📜 Dokumen Legal (`/api/legal` & `/api/auth/terms`)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/api/auth/terms/seller` | `GET` | 🟢 Publik | Mengambil Syarat & Ketentuan dan Kebijakan Privasi mitra terbitan aktif dari Edge KV Cache / D1. Rate limit 60/menit. |
| `/api/legal/admin/documents` | `GET` | 👑 Super Admin | Mengambil daftar seluruh dokumen legal aktif beserta metadata versi dan editor. Rate limit 60/menit. |
| `/api/legal/admin/documents/:id` | `GET` | 👑 Super Admin | Mengambil naskah lengkap satu dokumen legal untuk dimuat ke editor. Rate limit 60/menit. |
| `/api/legal/admin/documents/:id` | `PUT` | 👑 Super Admin | Memperbarui dan menerbitkan naskah dokumen legal, mengarsipkan versi lama ke riwayat revisi, dan menginvalidasi KV cache. Rate limit 20/menit. |
| `/api/legal/admin/documents/:id/revisions` | `GET` | 👑 Super Admin | Mengambil riwayat revisi (audit trail kepatuhan hukum & UU PDP). Rate limit 30/menit. |
| `/api/legal/admin/documents/:id/rollback/:revId` | `POST` | 👑 Super Admin | Mengembalikan naskah dokumen ke snapshot revisi masa lalu. Rate limit 10/menit. |

---

## 🔍 SEO (Root `/`)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/` | `GET` | 🟢 Publik | Status dasar layanan. |
| `/sitemap.xml` | `GET` | 🟢 Publik | Sitemap index (artikel, produk, taksonomi). Rate limit 20/menit, cache 1 jam. |
| `/sitemap-posts-:page.xml` | `GET` | 🟢 Publik | Sub-sitemap artikel (maks 1000 URL/halaman). |
| `/sitemap-products-:page.xml` | `GET` | 🟢 Publik | Sub-sitemap produk (maks 1000 URL/halaman). |
| `/sitemap-taxonomy.xml` | `GET` | 🟢 Publik | Sub-sitemap kategori & tag. |
| `/robots.txt` | `GET` | 🟢 Publik | Direktif bot + link sitemap. |

---

## ✍️ Pendaftaran & Kurasi Penulis (`/api/users` & `/api/auth`)
| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/api/auth/sso/hub/init` | `GET` | 🟢 Publik | Inisialisasi alur SSO Hub Asisten Guru. Menerima query parameter opsional `?app_id=seo-60936` untuk Studio Penulis / SEO atau default `mitra-asisten-guru`. Dilengkapi CSRF state atomik dan strict host whitelist. Rate limit 10/menit. |
| `/api/auth/sso/hub/callback` | `POST` | 🟢 Publik | Validasi dan konsumsi token JWT Hub secara satu kali pakai, upsert akun pengguna (default status `writer_status: 'none'`), dan menerbitkan token sesi JWT. Rate limit 10/menit. |
| `/api/users/writer/onboarding` | `POST` | 🔴 Login | Pengajuan pendaftaran kurasi penulis baru (nama, no whatsapp, bio, niche utama, tautan portofolio/sampel artikel, pengalaman, motivasi). Memperbarui status ke `pending`. Proteksi anti-IDOR via session token. Rate limit 10/menit. |
| `/api/users/writer/status` | `GET` | 🔴 Login | Pengecekan real-time status kurasi penulis pengguna yang sedang login (`none`, `pending`, `approved`, `rejected`) beserta catatan evaluasi penolakan. |
| `/api/users/writers/pending` | `GET` | 🛡️ Editor, Admin, Super Admin | Mengambil antrean calon penulis berstatus pending yang menunggu evaluasi kurasi. Rate limit 60/menit. |
| `/api/users/writers` | `GET` | 🛡️ Editor, Admin, Super Admin | Mengambil riwayat seluruh pendaftar penulis dengan filter status (`all`, `pending`, `approved`, `rejected`) dan pencarian nama/email/niche. Rate limit 60/menit. |
| `/api/users/writers/:id/approve` | `PUT` | 🛡️ Editor, Admin, Super Admin | Menyetujui pendaftaran calon penulis. Secara atomik memperbarui `writer_status = 'approved'` dan menyematkan `role-writer` ke tabel `user_roles`. Rate limit 30/menit. |
| `/api/users/writers/:id/reject` | `PUT` | 🛡️ Editor, Admin, Super Admin | Menolak pendaftaran calon penulis dengan alasan evaluasi yang wajib diisi dan mencabut `role-writer`. Rate limit 30/menit. |

---

## 🌐 Edge Reverse Proxy Studio SEO (`seo.asisten-guru.id`)
Worker reverse proxy mandiri di domain utama `asisten-guru.id` (Zone Akun Cloudflare B):
- Meneruskan `/api/*` secara transparan ke origin `cms.asisten-guru.my.id`.
- Melakukan penulisan ulang header cookie (`Set-Cookie`) agar berstatus **Host-Only Same-Origin** pada `seo.asisten-guru.id`.
- Meneruskan dan menyajikan dokumen legal `/tos` & `/privacy` dengan caching Edge KV 24 jam.
- Meneruskan aset statis dan rute SPA ke origin `asisten-guru.my.id` dengan fallback `index.html`.
- Menerapkan header keamanan browser ketat: `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `Permissions-Policy`.

---

## 🤖 AI Agent Model Context Protocol (`/mcp`, `/api/mcp-oauth` & `/api/mcp-keys`)
Seluruh koneksi MCP diakses melalui domain resmi **`https://seo.asisten-guru.id/mcp`** (khusus Penulis) dan **`https://mitra.asisten-guru.id/mcp`** (khusus Seller) dengan **Domain Masking Penuh** sehingga arsitektur internal tidak pernah terlihat oleh klien.

| Endpoint | Method | Proteksi | Keterangan |
| :--- | :---: | :--- | :--- |
| `/mcp` | `POST` / `ALL` | 🔑 Bearer Agent Token / OAuth 2.1 PKCE (`ag_writer_*`, `ag_seller_*`, `ag_admin_*`) | Endpoint Native Stateless MCP (`createMcpHandler` dari `agents/mcp/server`) sekaligus Dual-Mode JSON-RPC 2.0 / Shorthand JSON Gateway untuk Chatbot HTTP Client (Python, `curl`, `fetch`, ChatGPT Actions). Mengekspos tools draf artikel (`create_draft_article`, `update_draft_article`, `get_draft_article_detail`, `get_my_article_drafts`, `analyze_seo_geo`, `get_writer_sop_and_guidelines`, `upload_article_media`) dan/atau draf produk (`create_draft_product`, `update_draft_product`, `get_draft_product_detail`, `get_my_product_drafts`, `get_seller_sop_and_guidelines`, `upload_product_media`) sesuai isolasi `domain_scope` & RBAC real-time. **Super Admin dilarang menggunakan MCP.** Tidak ada fitur kurasi AI; seluruh konten dikunci pada `status = 'draft'`. Rate limit 60/menit per token fingerprint. |
| `/mcp/article/detail` | `GET` | 🔑 Bearer Writer Token (`ag_writer_*`) | Mengambil isi naskah lengkap (HTML), judul, metadata SEO/GEO, kategori, tag, dan status draf artikel (`post_id` atau `id`). Rate limit 60/menit. |
| `/mcp/article/update` | `POST` | 🔑 Bearer Writer Token (`ag_writer_*`) | Memperbarui draf artikel milik sendiri secara penuh maupun parsial (judul, isi naskah, kategori, tag, SEO/GEO). Rate limit 60/menit. |
| `/mcp/product/detail` | `GET` | 🔑 Bearer Seller Token (`ag_seller_*`) | Mengambil detail lengkap draf produk digital termasuk deskripsi, harga, kategori, gambar, kunci berkas materi .zip, dan catatan kurasi (`product_id` atau `id`). Rate limit 60/menit. |
| `/mcp/product/update` | `POST` | 🔑 Bearer Seller Token (`ag_seller_*`) | Memperbarui draf produk digital milik toko sendiri secara penuh maupun parsial (judul, deskripsi, harga, kategori, gambar, berkas .zip). Rate limit 60/menit. |
| `/mcp/openapi.json` | `GET` | 🟢 Publik | Menyajikan skema OpenAPI 3.1.0 otomatis untuk pengimporan satu-klik (*Import from URL*) pada ChatGPT Custom GPT Actions atau asisten AI eksternal. Menyesuaikan daftar tools berdasarkan domain (`seo.asisten-guru.id` untuk Penulis atau `mitra.asisten-guru.id` untuk Seller). |
| `/.well-known/oauth-protected-resource` | `GET` | 🟢 Publik | Metadata sumber daya OAuth 2.1 (RFC 9728) yang mengarahkan klien MCP ke otorisasi PKCE pada `seo.asisten-guru.id` atau `mitra.asisten-guru.id`. |
| `/.well-known/oauth-authorization-server` | `GET` | 🟢 Publik | Metadata server otorisasi OAuth 2.1 (RFC 8414) dengan dukungan wajib `code_challenge_methods_supported: ["S256"]`. |
| `/api/mcp-oauth/register` | `POST` | 🟢 Publik | Dynamic Client Registration (RFC 7591) khusus untuk asisten AI pembuatan konten (Claude Desktop / Claude.ai, ChatGPT / OpenAI) sebelum memulai PKCE. Memvalidasi daftar putih `redirect_uris` secara ketat. Rate limit 15/menit. |
| `/api/mcp-oauth/authorize` | `GET` | 🟢 Publik | Titik masuk OAuth 2.1 PKCE (`S256`). Memvalidasi `redirect_uri` terhadap daftar putih asisten AI konten (loopback `127.0.0.1`/`localhost`, `claude.ai`, `chatgpt.com`/`openai.com`, serta skema native `claude:`, `chatgpt:`, `openai:`), menyimpan sesi PKCE klien, dan mengalihkan browser pengguna ke **Hub Utama (`https://asisten-guru.id/?sso_login=1&...`)** menggunakan PKCE berlapis. Rate limit 20/menit. |
| `/api/mcp-oauth/callback` | `GET` | 🟢 Publik | Menerima `code` otorisasi PKCE dari `https://asisten-guru.id` (mengunci sesi secara atomik untuk mencegah replay), menukarkan `code_verifier` ke `https://asisten-guru.id/api/sso/exchange`, memverifikasi JWT RS256 Hub (`app_id` wajib cocok dengan portal `seo-60936` atau `mitra-asisten-guru`) & RBAC real-time (memblokir Super Admin), dan mengembalikan one-time `code` ke asisten AI. Rate limit 20/menit. |
| `/api/mcp-oauth/token` | `POST` | 🟢 Publik (PKCE Verifier) | Memverifikasi `code_verifier` S256 dan kecocokan `redirect_uri`/`client_id` secara atomik (one-time use), memangkas kuota kunci lama (maks 5 aktif per user), dan menerbitkan token terisolasi (`ag_writer_*` atau `ag_seller_*`) dengan masa kedaluwarsa 30 hari. Rate limit 10/menit. |
| `/api/mcp-keys/guidelines` | `GET` | 🔴 Login (Non-Super Admin & Non-Blacklisted) | Mengambil skema dinamis ceklis SEO & GEO terbaru, SOP Penulis (Klub 85+), serta SOP Mitra Seller. Rate limit 60/menit. |
| `/api/mcp-keys` | `GET` | 🔴 Login (Non-Super Admin & Non-Blacklisted) | Menampilkan daftar API Key MCP milik pengguna yang sedang login beserta ringkasan kapabilitas RBAC (`eligible_for_writer`, `eligible_for_seller`). Diblokir jika user berada dalam daftar hitam MCP. Rate limit 30/menit. |
| `/api/mcp-keys` | `POST` | 🔴 Login (Non-Super Admin & Non-Blacklisted) | Membuat API Key MCP baru yang di-hash SHA-256 dengan waktu kedaluwarsa wajib (1–90 hari) dan terisolasi berdasarkan `domain_scope` (`writer`, `seller`, atau `all` khusus Admin). Diblokir mutlak jika user masuk daftar hitam MCP. Rate limit 10/menit. |
| `/api/mcp-keys/:id` | `DELETE` | 🔴 Login (Pemilik Kunci) | Mencabut dan menghapus API Key MCP milik pengguna secara permanen (Anti-IDOR). Rate limit 20/menit. |
| `/api/users/:id/mcp-blacklist` | `PUT` | 👑 Super Admin | Memasukkan atau memulihkan pengguna dari **Daftar Hitam (Blacklist) MCP** (`{ blacklisted: boolean, reason?: string }`). Saat `blacklisted = true`, secara atomik menandai akun (beserta akun dengan email atau `hub_account_id` yang sama), menghapus paksa seluruh `api_keys` dan `mcp_oauth_sessions` aktif milik pengguna, serta mencatat jejak audit ke `admin_audit_logs`. Rate limit 30/menit. |

---

## 🔗 Kontrak untuk Hub: Etalase Seller
Alur yang disarankan untuk halaman toko seller di Hub:
1. `GET /api/users/author/:sellerId` → nama, avatar, **foto sampul**, bio, sosial media.
2. `GET /api/products/public?seller_id=:sellerId&limit=12&offset=0` → katalog produk seller.
3. `avatar_url`/`cover_url` dari langkah 1 bersifat **relatif** → gabungkan dengan base URL CMS. Field `seller_*_url` dari langkah 2 sudah **absolut**.

> [!TIP]
> **Catatan Deployment:** semua rahasia (`JWT_SECRET`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD_HASH`, `BREVO_API_KEY`, `HUB_PUBLIC_KEY`, `HUB_URL`, `ALLOWED_ORIGINS`) wajib dikelola lewat secret manager, bukan di source code. Deploy hanya lewat CLI, bukan auto-deploy dari repositori.

