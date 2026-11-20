-- ==============================================================================
-- MIGRASI SKEMA: DATABASE KATALOG PRODUK DIGITAL (cms-products-db)
-- Database Target UUID: 0edb7b50-70e0-4af9-9a5d-e75a2d9974d1
-- Binding Baru: DB_PRODUCTS
--
-- Catatan desain:
--   * Tabel ledger keuangan (sale_transactions, order_complaints,
--     product_price_history) TETAP di cms-db (DB utama) agar saldo, payout,
--     dan audit harga tetap atomik. Karena itu cms-db menyimpan "baris jangkar"
--     minimal di tabel products (hanya untuk integritas relasi ledger).
--   * Data penjual (nama toko, slug, avatar, status aktif) TIDAK disalin ke sini
--     agar tidak pernah basi. Data itu dibaca real-time dari cms-db.
-- ==============================================================================

-- 1. KATEGORI PRODUK (replika mandiri khusus tipe 'product')
CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'product',
    description TEXT,
    target_keywords TEXT,
    color TEXT,
    parent_id TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories(slug);
CREATE INDEX IF NOT EXISTS idx_categories_type ON categories(type);

-- 2. KATALOG PRODUK
CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    price INTEGER NOT NULL,
    original_price INTEGER,
    cover_image_key TEXT,
    cover_image_alt TEXT,
    detail_image_1_key TEXT,
    detail_image_1_alt TEXT,
    detail_image_2_key TEXT,
    detail_image_2_alt TEXT,
    detail_image_3_key TEXT,
    detail_image_3_alt TEXT,
    file_r2_key TEXT,
    status TEXT DEFAULT 'draft',
    author_id TEXT,
    category_id TEXT,
    meta_title TEXT,
    meta_description TEXT,
    view_count INTEGER DEFAULT 0,
    sales_count INTEGER DEFAULT 0,
    average_rating REAL DEFAULT 0,
    total_reviews INTEGER DEFAULT 0,
    review_notes TEXT,
    submitted_for_review_at DATETIME,
    reviewed_at DATETIME,
    reviewed_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
CREATE INDEX IF NOT EXISTS idx_products_status_created ON products(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_status_category ON products(status, category_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_status_author ON products(status, author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_curation_status ON products(status, submitted_for_review_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_category_created ON products(category_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_author ON products(author_id);

-- 3. ULASAN PRODUK (user_id merujuk akun di cms-db, tanpa FK lintas database)
CREATE TABLE IF NOT EXISTS product_reviews (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    UNIQUE(product_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_product_created ON product_reviews(product_id, created_at DESC);

