-- Session-level display name override for catalog components (workshop rename).
-- Safe to rerun.

BEGIN;

CREATE TABLE IF NOT EXISTS scope_session_component_overrides (
  session_id UUID NOT NULL REFERENCES scope_sessions (id) ON DELETE CASCADE,
  component_id UUID NOT NULL REFERENCES scope_components (id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, component_id)
);

CREATE INDEX IF NOT EXISTS scope_session_component_overrides_component_idx
  ON scope_session_component_overrides (component_id);

COMMIT;
