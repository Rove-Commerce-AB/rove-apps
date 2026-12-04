-- Project setting: prompt for a message when assigning owner/assignee.
-- Default false (opt-in). Safe to rerun.

BEGIN;

ALTER TABLE work_projects
  ADD COLUMN IF NOT EXISTS prompt_on_assign boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN work_projects.prompt_on_assign IS
  'When true, assigning an owner or assignee prompts for an optional message that becomes a comment.';

COMMIT;
