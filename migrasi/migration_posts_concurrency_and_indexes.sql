-- ==============================================================================
-- Migrasi: Optimistic Concurrency Control (OCC) & Database Indexing D1
-- File: migrasi/migration_posts_concurrency_and_indexes.sql
-- Database: cms-db (Cloudflare D1)
-- ==============================================================================

-- 1. Tambah kolom version untuk mencegah race condition (Optimistic Locking)
ALTER TABLE posts ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

-- 2. Indeks untuk pencarian naskah per penulis dan status (WHERE author_id = ? AND status = ?)
CREATE INDEX IF NOT EXISTS idx_posts_author_status 
ON posts(author_id, status, published_at DESC);

-- 3. Indeks untuk antrean kurasi naskah (WHERE status IN ('pending_review', 'revision') ORDER BY updated_at DESC)
CREATE INDEX IF NOT EXISTS idx_posts_status_updated 
ON posts(status, updated_at DESC);

-- 4. Indeks untuk pengurutan naskah berdasarkan waktu pembuatan terbaru
CREATE INDEX IF NOT EXISTS idx_posts_status_created 
ON posts(status, created_at DESC);

-- 5. Indeks pivot post_tags untuk mempercepat filter tag
CREATE INDEX IF NOT EXISTS idx_post_tags_tag_id 
ON post_tags(tag_id, post_id);

-- 6. Indeks media berdasarkan pengunggah untuk mempermudah audit kepemilikan berkas
CREATE INDEX IF NOT EXISTS idx_media_uploaded_by 
ON media(uploaded_by, created_at DESC);
