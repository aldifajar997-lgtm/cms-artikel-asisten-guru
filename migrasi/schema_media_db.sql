-- Skema Database Khusus Media (cms-media-db / DB_MEDIA)
-- Mengisolasi metadata berkas unggahan R2 (artikel, produk, avatar, sampul, latar etalase, foto sampel) dari cms-db

CREATE TABLE IF NOT EXISTS media (
    id TEXT PRIMARY KEY,
    r2_key TEXT UNIQUE NOT NULL,
    file_name TEXT,
    alt_text TEXT,
    mime_type TEXT,
    size_bytes INTEGER,
    width INTEGER,
    height INTEGER,
    uploaded_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_media_uploaded_by_created
ON media(uploaded_by, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_media_r2_key_uploaded
ON media(r2_key, uploaded_by);

