-- ============================================================
-- MIGRATION: Logs, Redirect History & Audit Trail Database (DB_LOGS)
-- Database: cms-logs-db
-- Tanggal: 2026-11-04
-- ============================================================
-- Catatan Arsitektur:
-- Database terpisah (Slot #3 dari 10 kuota D1) untuk menampung data log masa depan,
-- riwayat perubahan slug SEO (301 redirect), log pengiriman notifikasi WhatsApp,
-- serta jejak audit kurasi admin tanpa membebani kapasitas database utama (cms-db).

-- 1. Tabel Riwayat Perubahan Slug SEO (301 Redirect Artikel & Produk)
CREATE TABLE IF NOT EXISTS slug_history (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL, -- 'post' atau 'product'
  reference_id TEXT NOT NULL,
  old_slug TEXT NOT NULL,
  new_slug TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_slug_history_old_type ON slug_history(old_slug, type);

-- 2. Tabel Log Pengiriman Notifikasi WhatsApp Gateway
CREATE TABLE IF NOT EXISTS wa_notification_logs (
  id TEXT PRIMARY KEY,
  recipient_phone TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('sent', 'failed')),
  error_message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_wa_logs_created ON wa_notification_logs(created_at DESC);

-- 3. Tabel Jejak Audit Tindakan Admin & Kurator (Audit Trail)
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL, -- mis. 'approve_seller', 'reject_seller', 'approve_writer', 'delete_media'
  target_type TEXT NOT NULL, -- 'user', 'product', 'post', 'media', 'legal'
  target_id TEXT NOT NULL,
  metadata TEXT, -- JSON ringkasan perubahan
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON admin_audit_logs(target_type, target_id, created_at DESC);

