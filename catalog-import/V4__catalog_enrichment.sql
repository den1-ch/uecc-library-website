-- Library Manager: catalog enrichment (Phase 1 of website CATALOG_PLAN.md)
-- Copy to: library/src/main/resources/db/migration/V4__catalog_enrichment.sql
-- (check that V4 is the next free number in that folder).
-- SQLite: ADD COLUMN only; UNIQUE index is created separately.

ALTER TABLE books ADD COLUMN public_code TEXT;             -- stable public id: B-00001 / LIB-00042
ALTER TABLE books ADD COLUMN series TEXT;
ALTER TABLE books ADD COLUMN volume INTEGER;
ALTER TABLE books ADD COLUMN year INTEGER;
ALTER TABLE books ADD COLUMN city TEXT;
ALTER TABLE books ADD COLUMN publisher_name TEXT;          -- publisher without city/year
ALTER TABLE books ADD COLUMN language TEXT DEFAULT 'uk';
ALTER TABLE books ADD COLUMN is_public INTEGER NOT NULL DEFAULT 1;
ALTER TABLE books ADD COLUMN cover_source TEXT;            -- photo | web | none
ALTER TABLE books ADD COLUMN description_source_url TEXT;  -- required when description is set
ALTER TABLE books ADD COLUMN enrichment_status TEXT NOT NULL DEFAULT 'raw';  -- raw | matched | reviewed
ALTER TABLE books ADD COLUMN legacy_key TEXT;
ALTER TABLE books ADD COLUMN legacy_title TEXT;
ALTER TABLE books ADD COLUMN legacy_author TEXT;
ALTER TABLE books ADD COLUMN duplicate_group TEXT;         -- review aid, cleared after decision

CREATE UNIQUE INDEX IF NOT EXISTS idx_books_public_code ON books(public_code)
    WHERE public_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_books_series ON books(series);
