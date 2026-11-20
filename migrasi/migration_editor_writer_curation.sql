-- File: migrasi/migration_editor_writer_curation.sql
-- 1. Cabut seluruh hak akses produk dari role Editor agar Editor murni hanya mengkurasi artikel
DELETE FROM role_permissions 
WHERE role_id = (SELECT id FROM roles WHERE name = 'Editor' OR id = 'role-editor')
  AND permission_id IN (
    SELECT id FROM permissions 
    WHERE name IN ('create_product', 'edit_product', 'delete_product', 'edit_any_product')
  );

-- 2. Verifikasi hak akses role Editor setelah pencabutan
SELECT r.name as RoleName, p.name as PermissionName 
FROM roles r 
JOIN role_permissions rp ON r.id = rp.role_id 
JOIN permissions p ON rp.permission_id = p.id
WHERE r.name = 'Editor';
