-- Per-session feature title override (does not mutate catalog template).
-- Safe to rerun.

BEGIN;

ALTER TABLE scope_session_decisions
  ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT '';

COMMIT;
