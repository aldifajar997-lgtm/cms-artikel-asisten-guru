-- ==============================================================================
-- PEMBERSIHAN REDUNDANSI DATA & SKEMA TABEL LAMA DARI cms-db (DB Utama)
-- Database Target: cms-db (a2d327e3-fb36-47e5-b08b-acc78c9f0041)
-- Tanggal: 2026-11-04
-- ==============================================================================
-- Catatan:
-- Seluruh data dan operasi CRUD untuk tabel-tabel di bawah ini telah dimigrasikan
-- sepenuhnya ke database khusus masing-masing:
--   1. posts, post_tags, tags, posts_search, categories (article) -> cms_asisten_guru (DB_POSTS)
--   2. products, product_reviews, categories (product)            -> cms-products-db (DB_PRODUCTS)
--   3. store_daily_analytics                                      -> cms-analytics-db (DB_ANALYTICS)
--   4. slug_history                                               -> cms-logs-db (DB_LOGS)
-- ==============================================================================

-- 1. Hapus trigger FTS5 dan tabel virtual posts_search di cms-db
DROP TRIGGER IF EXISTS posts_search_insert;
DROP TRIGGER IF EXISTS posts_search_delete;
DROP TRIGGER IF EXISTS posts_search_update;
DROP TABLE IF EXISTS posts_search;

-- 2. Hapus tabel artikel & tag yang sudah dimigrasikan ke DB_POSTS
DROP TABLE IF EXISTS post_tags;
DROP TABLE IF EXISTS posts;
DROP TABLE IF EXISTS tags;

-- 3. Hapus tabel katalog produk & ulasan yang sudah dimigrasikan ke DB_PRODUCTS
DROP TABLE IF EXISTS product_reviews;
DROP TABLE IF EXISTS products;

-- 4. Hapus tabel kategori redundan (kini terpisah murni di DB_POSTS & DB_PRODUCTS)
DROP TABLE IF EXISTS categories;

-- 5. Hapus tabel analitik harian redundan (kini murni di DB_ANALYTICS)
DROP TABLE IF EXISTS store_daily_analytics;

-- 6. Hapus tabel riwayat slug redundan (kini murni di DB_LOGS)
DROP TABLE IF EXISTS slug_history;

