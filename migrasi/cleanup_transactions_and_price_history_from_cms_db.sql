-- =================================================================================
-- CLEANUP MIGRATION: Drop Redundant Transaction, Ledger & Price History Tables from cms-db (DB)
-- Pastikan semua data telah dimigrasikan ke:
--   1. cms-products-db (DB_PRODUCTS) -> product_price_history
--   2. cms-transactions-db (DB_TRANSACTIONS) -> admin_fee_config, seller_fee_overrides,
--      withdrawal_requests, sale_transactions, order_complaints
-- =================================================================================

PRAGMA foreign_keys = OFF;

DROP TABLE IF EXISTS order_complaints;
DROP TABLE IF EXISTS sale_transactions;
DROP TABLE IF EXISTS withdrawal_requests;
DROP TABLE IF EXISTS seller_fee_overrides;
DROP TABLE IF EXISTS admin_fee_config;
DROP TABLE IF EXISTS product_price_history;

PRAGMA foreign_keys = ON;
PRAGMA optimize;
