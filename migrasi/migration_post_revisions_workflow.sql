-- ==============================================================================
-- MIGRASI SKEMA: ALUR REVISI & PEMBARUAN ARTIKEL PASCA-TERBIT (ZERO-DOWNTIME)
-- Target Database: DB_POSTS (cms_asisten_guru)
-- Sifat: 100% Aditif & Backward-Compatible (tidak mengubah tabel posts aktif)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS post_revisions (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    slug TEXT NOT NULL,
    excerpt TEXT,
    content TEXT,
    featured_image TEXT,
    featured_image_alt TEXT,
    featured_image_caption TEXT,
    meta_title TEXT,
    meta_description TEXT,
    focus_keyword TEXT,
    secondary_keywords TEXT,
    seo_score INTEGER,
    geo_score INTEGER,
    geo_original_angle INTEGER DEFAULT 0,
    geo_comprehensive INTEGER DEFAULT 0,
    word_count INTEGER,
    reading_time_minutes INTEGER,
    category_id TEXT,
    tag_ids TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    initiated_by TEXT NOT NULL DEFAULT 'writer',
    writer_summary TEXT,
    editor_notes TEXT,
    requested_by TEXT,
    reviewed_by TEXT,
    reviewed_at DATETIME,
    base_version INTEGER DEFAULT 1,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indeks untuk pencarian revisi aktif per artikel secara O(log N)
CREATE INDEX IF NOT EXISTS idx_post_revisions_post_status
ON post_revisions(post_id, status, updated_at DESC);

-- Indeks untuk antrean kurasi revisi (Editor/Admin) dan daftar tugas pembaruan (Penulis)
CREATE INDEX IF NOT EXISTS idx_post_revisions_status_updated
ON post_revisions(status, updated_at DESC);

-- Invarian Atomik Anti-Race-Condition: Maksimal SATU revisi aktif per artikel pada satu waktu
CREATE UNIQUE INDEX IF NOT EXISTS idx_post_revisions_one_active_per_post
ON post_revisions(post_id)
WHERE status IN ('draft', 'pending_review', 'revision_requested');
