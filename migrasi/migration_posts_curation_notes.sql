-- Migration: Add curation_notes to posts table for editor-to-writer feedback
ALTER TABLE posts ADD COLUMN curation_notes TEXT;
