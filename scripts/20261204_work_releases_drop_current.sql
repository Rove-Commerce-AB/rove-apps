-- Drop "current" as a release status. Open releases are just planned.
-- Safe to rerun.

BEGIN;

UPDATE work_releases
SET status = 'planned', updated_at = now()
WHERE status = 'current';

DROP INDEX IF EXISTS work_releases_one_current_idx;

ALTER TABLE work_releases
  DROP CONSTRAINT IF EXISTS work_releases_status_check;

ALTER TABLE work_releases
  ADD CONSTRAINT work_releases_status_check CHECK (
    status IN ('planned', 'released')
  );

COMMIT;
