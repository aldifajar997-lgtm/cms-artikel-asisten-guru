-- =====================================================================
-- PEMBERSIHAN DATA ARTIKEL DI cms-db (PASCA MIGRASI KE cms_asisten_guru)
-- =====================================================================
-- Seluruh data artikel, tag, dan kategori artikel telah tersimpan
-- dan aktif melayani trafik produksi di database binding DB_POSTS.
--
-- Query di bawah ini HANYA menghapus baris data artikel dari cms-db.
-- Struktur tabel tetap dipertahankan. Data produk & marketplace TETAP AMAN.
-- =====================================================================

-- 1. Bersihkan tabel relasi artikel-tag
DELETE FROM post_tags;

-- 2. Bersihkan seluruh baris artikel lama di cms-db
DELETE FROM posts;

-- 3. Bersihkan entri FTS5 virtual table pencarian artikel di cms-db
DELETE FROM posts_search;

-- 4. Bersihkan tag artikel di cms-db
DELETE FROM tags;

-- 5. Bersihkan hanya kategori bertipe 'article' (Kategori 'product' TIDAK DISENTUH)
DELETE FROM categories WHERE type = 'article';

