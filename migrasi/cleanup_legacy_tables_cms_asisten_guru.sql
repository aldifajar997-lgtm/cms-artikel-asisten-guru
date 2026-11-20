-- ==============================================================================
-- CLEANUP: Menghapus 19 Tabel Legacy Lama (Agustus 2026) dari cms_asisten_guru
-- Database: cms_asisten_guru (DB_POSTS)
-- UUID: a68f1500-c0d9-45ca-8ca1-307450156a97
-- ==============================================================================

DROP TABLE IF EXISTS _cf_KV;
DROP TABLE IF EXISTS auth_account;
DROP TABLE IF EXISTS auth_api_tokens;
DROP TABLE IF EXISTS auth_password_history;
DROP TABLE IF EXISTS auth_session;
DROP TABLE IF EXISTS auth_tenant;
DROP TABLE IF EXISTS auth_tenant_invitation;
DROP TABLE IF EXISTS auth_tenant_member;
DROP TABLE IF EXISTS auth_tenant_team;
DROP TABLE IF EXISTS auth_two_factor;
DROP TABLE IF EXISTS auth_user;
DROP TABLE IF EXISTS auth_verification;
DROP TABLE IF EXISTS document_facets;
DROP TABLE IF EXISTS document_permissions;
DROP TABLE IF EXISTS document_references;
DROP TABLE IF EXISTS document_types;
DROP TABLE IF EXISTS documents;
DROP TABLE IF EXISTS form_submissions;
DROP TABLE IF EXISTS forms;

