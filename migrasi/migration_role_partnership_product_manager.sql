-- ==============================================================================
-- Migrasi: Penambahan Role Manager Kemitraan & Produk (Partnership & Product Manager)
-- File: migrasi/migration_role_partnership_product_manager.sql
-- Database: cms-db (Cloudflare D1)
-- ==============================================================================

-- 1. Tambah definisi Role baru
INSERT OR IGNORE INTO roles (id, name, description) 
VALUES ('role-partnership-product', 'Manager Kemitraan & Produk', 'Pengelolaan Verifikasi Kemitraan Seller dan Peninjauan Mutu Produk Digital');

-- 2. Tambah Permission Khusus Marketplace & Seller jika belum ada
INSERT OR IGNORE INTO permissions (id, name) VALUES ('perm_curate_product', 'curate_product');
INSERT OR IGNORE INTO permissions (id, name) VALUES ('perm_approve_seller', 'approve_seller');
INSERT OR IGNORE INTO permissions (id, name) VALUES ('perm_inspect_product_files', 'inspect_product_files');

-- 3. Petakan Hak Akses ke Role Manager Kemitraan & Produk
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT 'role-partnership-product', id FROM permissions 
WHERE name IN (
  'view_dashboard',
  'curate_product',
  'approve_seller',
  'inspect_product_files',
  'edit_any_product'
);

-- 4. Pastikan Super Admin dan Admin juga mewarisi permission ini
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id 
FROM roles r, permissions p
WHERE r.name IN ('Super Admin', 'Admin') 
  AND p.name IN ('curate_product', 'approve_seller', 'inspect_product_files');

-- 5. Verifikasi Hak Akses Role Baru
SELECT r.name as RoleName, p.name as PermissionName 
FROM roles r 
JOIN role_permissions rp ON r.id = rp.role_id 
JOIN permissions p ON rp.permission_id = p.id
WHERE r.id = 'role-partnership-product';
