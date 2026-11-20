-- ==============================================================================
-- MIGRASI SKEMA: DATABASE KONTEN & ARTIKEL (cms_asisten_guru)
-- Database Target UUID: a68f1500-c0d9-45ca-8ca1-307450156a97
-- Binding Baru: DB_POSTS
-- ==============================================================================

-- 1. TABEL KATEGORI (REPLIKA MANDIRI KHUSUS ARTIKEL)
CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'article',
    description TEXT,
    target_keywords TEXT,
    color TEXT,
    parent_id TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories(slug);
CREATE INDEX IF NOT EXISTS idx_categories_type ON categories(type);

-- 2. TABEL TAGS
CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tags_slug ON tags(slug);

-- 3. TABEL POSTS (DENGAN DENORMALISASI AUTHOR & KATEGORI UNTUK ZERO CROSS-DB JOIN)
CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL, 
    title TEXT NOT NULL,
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
    view_count INTEGER DEFAULT 0,
    author_id TEXT,
    author_name TEXT,
    author_avatar_url TEXT,
    category_id TEXT,
    category_name TEXT,
    category_slug TEXT,
    status TEXT DEFAULT 'draft',
    curation_notes TEXT,
    version INTEGER DEFAULT 1,
    published_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 4. TABEL RELASI POST_TAGS
CREATE TABLE IF NOT EXISTS post_tags (
    post_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
    tag_id TEXT REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, tag_id)
);

-- 5. INDEX PERFORMA & KECEPATAN QUERY
CREATE INDEX IF NOT EXISTS idx_posts_status_date ON posts(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_updated ON posts(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_views ON posts(status, view_count DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_category ON posts(status, category_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_author_status ON posts(author_id, status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status_created ON posts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_post_tags_tag_id ON post_tags(tag_id, post_id);

-- 6. FULL-TEXT SEARCH (FTS5) & TRIGGERS
CREATE VIRTUAL TABLE IF NOT EXISTS posts_search USING fts5(id UNINDEXED, title, content, excerpt);

CREATE TRIGGER IF NOT EXISTS posts_search_insert AFTER INSERT ON posts BEGIN
  INSERT INTO posts_search(id, title, content, excerpt) VALUES (new.id, new.title, new.content, new.excerpt);
END;

CREATE TRIGGER IF NOT EXISTS posts_search_delete AFTER DELETE ON posts BEGIN
  DELETE FROM posts_search WHERE id = old.id;
END;

CREATE TRIGGER IF NOT EXISTS posts_search_update AFTER UPDATE ON posts BEGIN
  UPDATE posts_search SET title = new.title, content = new.content, excerpt = new.excerpt WHERE id = new.id;
END;

