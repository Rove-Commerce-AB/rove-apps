-- Session-level project management percent for Scope workshops.
-- Safe to rerun.

BEGIN;

ALTER TABLE scope_sessions
  ADD COLUMN IF NOT EXISTS pm_percent NUMERIC(5, 2) NOT NULL DEFAULT 0;

ALTER TABLE scope_sessions
  DROP CONSTRAINT IF EXISTS scope_sessions_pm_percent_check;

ALTER TABLE scope_sessions
  ADD CONSTRAINT scope_sessions_pm_percent_check
  CHECK (pm_percent >= 0 AND pm_percent <= 100);

COMMIT;
