-- ============================================================================
-- MIGRASI ADITIF: Skema Blacklist MCP Pengguna (Zero-Downtime & Backward-Compatible)
-- Target Database: D1 Utama (cms-db)
-- Tujuan: Memungkinkan Super Admin memblokir akses MCP pada pengguna tertentu
--         secara mutlak di seluruh jalur (OAuth PKCE, Token Bearer, & API Keys).
-- ============================================================================

ALTER TABLE users ADD COLUMN mcp_blacklisted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN mcp_blacklisted_at DATETIME;
ALTER TABLE users ADD COLUMN mcp_blacklist_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_users_mcp_blacklisted ON users(mcp_blacklisted);
