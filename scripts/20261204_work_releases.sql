-- Work releases: project-scoped delivery targets (orthogonal to sprints).
-- Safe to rerun.

BEGIN;

CREATE TABLE IF NOT EXISTS work_releases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES work_projects (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target_date DATE,
  status TEXT NOT NULL DEFAULT 'planned',
  released_at TIMESTAMPTZ,
  notes_md TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT work_releases_name_nonempty CHECK (length(btrim(name)) > 0),
  CONSTRAINT work_releases_status_check CHECK (
    status IN ('planned', 'released')
  ),
  CONSTRAINT work_releases_released_at_check CHECK (
    (status = 'released' AND released_at IS NOT NULL)
    OR (status <> 'released' AND released_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS work_releases_project_status_idx
  ON work_releases (project_id, status, target_date NULLS LAST);

ALTER TABLE work_issues
  ADD COLUMN IF NOT EXISTS release_id UUID REFERENCES work_releases (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS work_issues_release_id_idx
  ON work_issues (release_id)
  WHERE release_id IS NOT NULL;

ALTER TABLE work_issue_events
  DROP CONSTRAINT IF EXISTS work_issue_events_kind_check;
ALTER TABLE work_issue_events
  ADD CONSTRAINT work_issue_events_kind_check
  CHECK (kind IN (
    'created',
    'title',
    'status',
    'owner',
    'assignees',
    'labels',
    'description',
    'current_state',
    'next_step',
    'comment',
    'file',
    'relation',
    'estimate',
    'priority',
    'requirement',
    'out_of_scope',
    'reference',
    'sprint',
    'schedule',
    'type',
    'component',
    'pre_deploy',
    'moved',
    'scope',
    'release'
  ));

COMMIT;
