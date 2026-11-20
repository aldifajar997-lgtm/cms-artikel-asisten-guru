-- ==============================================================================
-- Migrasi: Registrasi & Kurasi Penulis Artikel (Writer Curation)
-- File: migrasi/migration_writer_curation.sql
-- ==============================================================================

-- 1. Penambahan Kolom Status Kurasi & Detail Kepenulisan pada Tabel users
ALTER TABLE users ADD COLUMN writer_status TEXT NOT NULL DEFAULT 'none'; 
-- Nilai valid: 'none' (baru via SSO, belum isi form), 'pending' (menunggu kurasi), 'approved' (disetujui), 'rejected' (ditolak), 'suspended' (dibekukan)

ALTER TABLE users ADD COLUMN writer_applied_at DATETIME;
ALTER TABLE users ADD COLUMN writer_approved_at DATETIME;
ALTER TABLE users ADD COLUMN writer_approved_by TEXT REFERENCES users(id);
ALTER TABLE users ADD COLUMN writer_rejection_reason TEXT;
ALTER TABLE users ADD COLUMN writing_experience TEXT;
ALTER TABLE users ADD COLUMN writing_sample_url TEXT;
ALTER TABLE users ADD COLUMN writing_motivation TEXT;

-- 2. Index Performa Pencarian Antrean Kurasi Penulis
CREATE INDEX IF NOT EXISTS idx_users_writer_status ON users(writer_status);
CREATE INDEX IF NOT EXISTS idx_users_writer_applied_at ON users(writer_applied_at DESC);

-- 3. Set akun default (super_admin, admin, editor, writer yang sudah ada) menjadi 'approved'
UPDATE users 
SET writer_status = 'approved', writer_approved_at = CURRENT_TIMESTAMP 
WHERE id = 'super_admin' 
   OR id IN (
     SELECT ur.user_id FROM user_roles ur 
     JOIN roles r ON ur.role_id = r.id 
     WHERE r.name IN ('Super Admin', 'Admin', 'Editor', 'Writer')
   );
