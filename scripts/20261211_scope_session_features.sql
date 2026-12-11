-- Session-only features/tasks (per workshop), without polluting the catalog template.
-- Safe to rerun.

BEGIN;

ALTER TABLE scope_features
  ADD COLUMN IF NOT EXISTS session_id UUID
    REFERENCES scope_sessions (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS scope_features_session_idx
  ON scope_features (session_id)
  WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS scope_features_catalog_component_idx
  ON scope_features (component_id, sort_order, name)
  WHERE session_id IS NULL;

COMMIT;
