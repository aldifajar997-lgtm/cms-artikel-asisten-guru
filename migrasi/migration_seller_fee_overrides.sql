-- ============================================================
-- MIGRATION: Kebijakan Potongan Komisi Fleksibel Khusus Mitra
-- Versi: 1.0
-- Tanggal: 2026-10-28
-- ============================================================

CREATE TABLE IF NOT EXISTS seller_fee_overrides (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    
    -- Tarif komisi platform dalam basis points (1 bps = 0.01%)
    -- 0 bps   = 0% (Kreator 100%)
    -- 100 bps = 1% (Kreator 99%)
    -- 250 bps = 2.5% (Kreator 97.5%)
    -- 500 bps = 5% (Kreator 95%)
    -- 1500 bps = 15% (Tarif Standar Platform)
    fee_bps INTEGER NOT NULL CHECK(fee_bps >= 0 AND fee_bps <= 10000),
    
    -- Batas nominal minimal/maksimal potongan platform (opsional)
    min_fee INTEGER DEFAULT NULL,
    max_fee INTEGER DEFAULT NULL,
    
    -- Pembebasan biaya transfer antar bank (BI-Fast Rp 2.500) saat pencairan
    -- 0 = Tetap dipotong standar Rp 2.500
    -- 1 = Gratis (ditanggung platform)
    waive_disbursement_fee INTEGER NOT NULL DEFAULT 0 CHECK(waive_disbursement_fee IN (0, 1)),
    
    -- Periode aktif kebijakan khusus (Kanonikal UTC)
    valid_from DATETIME NOT NULL,
    valid_until DATETIME, -- NULL = Permanen sampai di-nonaktifkan manual
    
    -- Status kebijakan
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
    
    -- Keperluan Audit & Akuntansi
    label TEXT NOT NULL,          -- Contoh: "Promo Spesial Guru Inspiratif 0%", "Voucher Komisi 1%"
    internal_notes TEXT,         -- Alasan persetujuan oleh Super Admin
    set_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Index komposit untuk query pencarian instan pada saat transaksi terjadi
CREATE INDEX IF NOT EXISTS idx_seller_fee_lookup 
ON seller_fee_overrides(seller_id, status, valid_from, valid_until);

-- Tambah relasi ke sale_transactions agar setiap transaksi memiliki audit trail promo yang jelas
ALTER TABLE sale_transactions ADD COLUMN fee_override_id TEXT REFERENCES seller_fee_overrides(id) ON DELETE SET NULL;
