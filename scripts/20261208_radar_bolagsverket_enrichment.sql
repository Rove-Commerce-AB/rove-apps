-- Bolagsverket Värdefulla datamängder enrichment job + company fields.
-- Safe to rerun.

BEGIN;

ALTER TABLE radar_companies
  ADD COLUMN IF NOT EXISTS activity_description TEXT,
  ADD COLUMN IF NOT EXISTS is_operating BOOLEAN,
  ADD COLUMN IF NOT EXISTS registration_date DATE,
  ADD COLUMN IF NOT EXISTS bolagsverket_fetched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS bolagsverket_status TEXT;

ALTER TABLE radar_companies
  DROP CONSTRAINT IF EXISTS radar_companies_bolagsverket_status_chk;
ALTER TABLE radar_companies
  ADD CONSTRAINT radar_companies_bolagsverket_status_chk
  CHECK (
    bolagsverket_status IS NULL
    OR bolagsverket_status IN ('ok', 'not_found', 'error')
  );

CREATE INDEX IF NOT EXISTS radar_companies_bolagsverket_fetched_idx
  ON radar_companies (bolagsverket_fetched_at NULLS FIRST);

ALTER TABLE radar_job_configs
  DROP CONSTRAINT IF EXISTS radar_job_configs_job_type_check;
ALTER TABLE radar_job_configs
  ADD CONSTRAINT radar_job_configs_job_type_check
  CHECK (job_type IN (
    'company_import',
    'domain_enrichment',
    'tech_scan',
    'scb_directory_sync',
    'bolagsverket_enrichment'
  ));

ALTER TABLE radar_job_runs
  DROP CONSTRAINT IF EXISTS radar_job_runs_job_type_check;
ALTER TABLE radar_job_runs
  ADD CONSTRAINT radar_job_runs_job_type_check
  CHECK (job_type IN (
    'company_import',
    'domain_enrichment',
    'tech_scan',
    'scb_directory_sync',
    'bolagsverket_enrichment'
  ));

INSERT INTO radar_job_configs (
  job_type,
  schedule_enabled,
  schedule_cron,
  paused,
  max_items_per_run,
  request_delay_ms
)
VALUES (
  'bolagsverket_enrichment',
  true,
  '0 3 * * *',
  false,
  200,
  1100
)
ON CONFLICT (job_type) DO UPDATE
SET
  schedule_cron = EXCLUDED.schedule_cron,
  max_items_per_run = COALESCE(radar_job_configs.max_items_per_run, EXCLUDED.max_items_per_run),
  request_delay_ms = COALESCE(NULLIF(radar_job_configs.request_delay_ms, 0), EXCLUDED.request_delay_ms);

COMMIT;
