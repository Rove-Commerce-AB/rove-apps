-- Project setting: allow multiple assignees in addition to owner.
-- Default true preserves current boards. Safe to rerun.

BEGIN;

ALTER TABLE work_projects
  ADD COLUMN IF NOT EXISTS allow_assignees boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN work_projects.allow_assignees IS
  'When false, Work UI only shows Owner (assignee rows are kept but hidden).';

COMMIT;
