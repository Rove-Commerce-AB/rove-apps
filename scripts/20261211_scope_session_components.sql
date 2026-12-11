-- Session-only components (workshop categories) without polluting the catalog.
-- Safe to rerun.

BEGIN;

ALTER TABLE scope_components
  ADD COLUMN IF NOT EXISTS session_id UUID
    REFERENCES scope_sessions (id) ON DELETE CASCADE;

ALTER TABLE scope_components
  DROP CONSTRAINT IF EXISTS scope_components_catalog_id_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS scope_components_catalog_name_unique
  ON scope_components (catalog_id, name)
  WHERE session_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS scope_components_session_name_unique
  ON scope_components (catalog_id, session_id, name)
  WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS scope_components_session_idx
  ON scope_components (session_id)
  WHERE session_id IS NOT NULL;

COMMIT;
