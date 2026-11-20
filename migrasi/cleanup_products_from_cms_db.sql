-- ============================================================================
-- PEMBERSIHAN DATA PRODUK DARI cms-db SETELAH MIGRASI KE cms-products-db
-- Serta pelepasan FK lintas-DB (REFERENCES products(id)) pada tabel ledger
-- di cms-db agar pencatatan transaksi & riwayat harga tidak memerlukan data
-- produk di cms-db.
-- ============================================================================

PRAGMA defer_foreign_keys = ON;

-- 1. Recreate product_price_history tanpa REFERENCES products(id) (pertahankan seluruh data)
CREATE TABLE product_price_history_new (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    price INTEGER NOT NULL,
    original_price INTEGER,
    changed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    change_reason TEXT,
    effective_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO product_price_history_new (id, product_id, price, original_price, changed_by, change_reason, effective_at, created_at)
SELECT id, product_id, price, original_price, changed_by, change_reason, effective_at, created_at FROM product_price_history;

DROP TABLE product_price_history;
ALTER TABLE product_price_history_new RENAME TO product_price_history;

CREATE INDEX IF NOT EXISTS idx_price_history_product ON product_price_history(product_id, effective_at DESC);

-- 2. Recreate sale_transactions tanpa REFERENCES products(id) (pertahankan seluruh data jika ada)
CREATE TABLE sale_transactions_new (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    seller_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    price_history_id TEXT REFERENCES product_price_history(id) ON DELETE SET NULL,
    gross_amount INTEGER NOT NULL,
    fee_config_id TEXT REFERENCES admin_fee_config(id) ON DELETE SET NULL,
    applied_fee_bps INTEGER NOT NULL DEFAULT 0,
    admin_fee_amount INTEGER NOT NULL DEFAULT 0,
    seller_net_amount INTEGER NOT NULL,
    hub_transaction_id TEXT UNIQUE NOT NULL,
    buyer_hub_id TEXT,
    status TEXT NOT NULL DEFAULT 'settled' CHECK(status IN ('settled', 'refunded')),
    paid_at DATETIME NOT NULL,
    processed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    payout_status TEXT NOT NULL DEFAULT 'pending' CHECK(payout_status IN ('pending', 'transferred', 'skipped')),
    payout_at DATETIME,
    payout_note TEXT,
    withdrawal_request_id TEXT REFERENCES withdrawal_requests(id) ON DELETE SET NULL,
    payment_method TEXT,
    hold_until DATETIME,
    dispute_status TEXT NOT NULL DEFAULT 'none',
    purchased_file_r2_key TEXT,
    fee_override_id TEXT REFERENCES seller_fee_overrides(id) ON DELETE SET NULL
);

INSERT INTO sale_transactions_new SELECT * FROM sale_transactions;

DROP TABLE sale_transactions;
ALTER TABLE sale_transactions_new RENAME TO sale_transactions;

CREATE INDEX IF NOT EXISTS idx_sale_seller ON sale_transactions(seller_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_sale_product ON sale_transactions(product_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_sale_status ON sale_transactions(status, payout_status);
CREATE INDEX IF NOT EXISTS idx_sale_hub_txn ON sale_transactions(hub_transaction_id);
CREATE INDEX IF NOT EXISTS idx_sale_payment_method ON sale_transactions(seller_id, payment_method);
CREATE INDEX IF NOT EXISTS idx_sale_hold_until ON sale_transactions(seller_id, hold_until, payout_status);
CREATE INDEX IF NOT EXISTS idx_sale_withdrawal ON sale_transactions(withdrawal_request_id);
CREATE INDEX IF NOT EXISTS idx_sale_purchased_file ON sale_transactions(product_id, buyer_hub_id, purchased_file_r2_key);
CREATE INDEX IF NOT EXISTS idx_sale_withdrawable_lookup ON sale_transactions(seller_id, status, payout_status, withdrawal_request_id);

-- 3. Recreate order_complaints tanpa REFERENCES products(id) (pertahankan seluruh data jika ada)
CREATE TABLE order_complaints_new (
    id TEXT PRIMARY KEY,
    transaction_id TEXT NOT NULL REFERENCES sale_transactions(id) ON DELETE CASCADE,
    hub_transaction_id TEXT NOT NULL,
    buyer_hub_id TEXT NOT NULL,
    seller_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    product_id TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('corrupt_file', 'broken_link', 'content_mismatch', 'other')),
    reason TEXT NOT NULL,
    evidence_urls TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'seller_replied', 'under_review', 'resolved_refunded', 'resolved_rejected')),
    seller_response TEXT,
    seller_replacement_url TEXT,
    seller_responded_at DATETIME,
    admin_notes TEXT,
    resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    resolved_at DATETIME,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO order_complaints_new SELECT * FROM order_complaints;

DROP TABLE order_complaints;
ALTER TABLE order_complaints_new RENAME TO order_complaints;

CREATE INDEX IF NOT EXISTS idx_complaints_seller ON order_complaints(seller_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_hub_txn ON order_complaints(hub_transaction_id);
CREATE INDEX IF NOT EXISTS idx_order_complaints_txn ON order_complaints(transaction_id);

-- 4. Bersihkan seluruh data ulasan & produk di cms-db yang sudah dimigrasikan ke cms-products-db
DELETE FROM product_reviews;
DELETE FROM products;

