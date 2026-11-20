-- ============================================================
-- MIGRATION: Analytics & Telemetry Isolated Database (DB_ANALYTICS)
-- Database: cms-analytics-db
-- Tanggal: 2026-11-04
-- ============================================================
-- Catatan Arsitektur:
-- Database terpisah khusus untuk menampung aliran data telemetri dan analitik baru
-- (store_daily_analytics) guna menghemat kuota storage 500MB per DB pada Free Tier
-- serta membebaskan DB utama (cms-db) dari beban write-lock harian.
-- Tidak menggunakan REFERENCES users(id) karena tabel users berada di DB utama.

CREATE TABLE IF NOT EXISTS store_daily_analytics (
    id TEXT PRIMARY KEY, -- Deterministic ID: {seller_id}:{date}:{event_type}:{source}:{device_type}
    seller_id TEXT NOT NULL,
    product_id TEXT NOT NULL DEFAULT '', -- String kosong untuk kunjungan etalase toko
    date TEXT NOT NULL, -- Format: YYYY-MM-DD
    event_type TEXT NOT NULL CHECK(event_type IN ('store_view', 'product_view', 'checkout_intent')),
    source TEXT NOT NULL DEFAULT 'direct', -- 'whatsapp', 'instagram', 'tiktok', 'facebook', 'google', 'direct', 'other'
    device_type TEXT NOT NULL DEFAULT 'mobile', -- 'mobile', 'tablet', 'desktop'
    count INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(seller_id, product_id, date, event_type, source, device_type)
);

-- Composite Covering Index untuk Query Agregasi Cepat (< 15ms)
CREATE INDEX IF NOT EXISTS idx_store_daily_seller_date 
ON store_daily_analytics(seller_id, date DESC, event_type, source);

CREATE INDEX IF NOT EXISTS idx_store_daily_product 
ON store_daily_analytics(product_id, date DESC) WHERE product_id != '';

