-- HubSpot CRM review queue: fuzzy suggestions + dismiss status.
-- Safe to rerun.

BEGIN;

ALTER TABLE radar_hubspot_unmatched
  ADD COLUMN IF NOT EXISTS suggestions JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE radar_hubspot_unmatched
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';

ALTER TABLE radar_hubspot_unmatched
  DROP CONSTRAINT IF EXISTS radar_hubspot_unmatched_status_chk;
ALTER TABLE radar_hubspot_unmatched
  ADD CONSTRAINT radar_hubspot_unmatched_status_chk
  CHECK (status IN ('pending', 'dismissed'));

CREATE INDEX IF NOT EXISTS radar_hubspot_unmatched_status_idx
  ON radar_hubspot_unmatched (status, name);

COMMIT;
