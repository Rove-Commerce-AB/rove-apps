-- HubSpot CRM sync: pull platforms + partner onto radar companies.
-- Safe to rerun.

BEGIN;

ALTER TABLE radar_companies
  ADD COLUMN IF NOT EXISTS hubspot_platforms TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS hubspot_partners TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS hubspot_crm_synced_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS radar_companies_hubspot_platforms_idx
  ON radar_companies USING gin (hubspot_platforms);

CREATE INDEX IF NOT EXISTS radar_companies_hubspot_partners_idx
  ON radar_companies USING gin (hubspot_partners);

CREATE TABLE IF NOT EXISTS radar_hubspot_unmatched (
  hubspot_company_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT,
  platforms TEXT[] NOT NULL DEFAULT '{}',
  partners TEXT[] NOT NULL DEFAULT '{}',
  reason TEXT NOT NULL
    CHECK (reason IN ('missing_in_radar', 'ambiguous_name', 'ambiguous_domain')),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS radar_hubspot_unmatched_synced_idx
  ON radar_hubspot_unmatched (synced_at DESC);

ALTER TABLE radar_job_configs
  DROP CONSTRAINT IF EXISTS radar_job_configs_job_type_check;
ALTER TABLE radar_job_configs
  ADD CONSTRAINT radar_job_configs_job_type_check
  CHECK (job_type IN (
    'company_import',
    'domain_enrichment',
    'tech_scan',
    'scb_directory_sync',
    'bolagsverket_enrichment',
    'hubspot_crm_sync'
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
    'bolagsverket_enrichment',
    'hubspot_crm_sync'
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
  'hubspot_crm_sync',
  true,
  '0 3 * * *',
  false,
  500,
  0
)
ON CONFLICT (job_type) DO UPDATE
SET
  schedule_cron = EXCLUDED.schedule_cron,
  max_items_per_run = COALESCE(
    NULLIF(radar_job_configs.max_items_per_run, 0),
    EXCLUDED.max_items_per_run
  );

COMMIT;
