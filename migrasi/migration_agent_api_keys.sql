-- ==============================================================================
-- Migrasi: Tabel Manajemen API Keys Terisolasi untuk AI Agent MCP
-- File: migrasi/migration_agent_api_keys.sql
-- Database Target: cms-db (Cloudflare D1)
-- Keamanan:
-- 1. Anti-Static Token: Hanya menyimpan SHA-256 hash (key_hash) dengan waktu kedaluwarsa wajib (expires_at).
-- 2. Super Admin Protection: CHECK constraint melarang pembuatan kunci untuk akun 'super_admin'.
-- 3. Isolasi Domain (Writer vs Seller): Kolom domain_scope memisahkan token penulis artikel dan penjual produk.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL CHECK (user_id != 'super_admin'),
  name TEXT NOT NULL,
  domain_scope TEXT NOT NULL CHECK (domain_scope IN ('writer', 'seller', 'all')),
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes TEXT NOT NULL,
  last_used_at DATETIME,
  expires_at DATETIME NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);
CREATE INDEX IF NOT EXISTS idx_api_keys_user_active ON api_keys(user_id, is_active, domain_scope);

-- Tabel Sesi Sementara OAuth 2.1 + PKCE Bridge (MCP Client <-> Hub asisten-guru.id)
CREATE TABLE IF NOT EXISTS mcp_oauth_sessions (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  client_redirect_uri TEXT NOT NULL,
  client_state TEXT,
  client_code_challenge TEXT NOT NULL,
  client_code_challenge_method TEXT NOT NULL DEFAULT 'S256',
  hub_code_verifier TEXT NOT NULL,
  portal_domain TEXT NOT NULL CHECK (portal_domain IN ('writer', 'seller')),
  user_id TEXT CHECK (user_id IS NULL OR user_id != 'super_admin'),
  auth_code_hash TEXT UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mcp_oauth_code_hash ON mcp_oauth_sessions(auth_code_hash);
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_expires ON mcp_oauth_sessions(expires_at);

