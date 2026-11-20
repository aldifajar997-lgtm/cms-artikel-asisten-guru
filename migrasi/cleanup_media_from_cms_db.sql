-- Pembersihan Tabel Redundan media dari cms-db setelah dimigrasikan ke cms-media-db (DB_MEDIA)
DROP INDEX IF EXISTS idx_media_uploaded_by_created;
DROP INDEX IF EXISTS idx_media_r2_key_uploaded;
DROP INDEX IF EXISTS idx_media_uploaded_by;
DROP TABLE IF EXISTS media;

