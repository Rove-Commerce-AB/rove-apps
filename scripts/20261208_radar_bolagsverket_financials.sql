-- Bolagsverket digital annual-report key figures (omsättning / resultat).
-- Safe to rerun.

BEGIN;

ALTER TABLE radar_companies
  ADD COLUMN IF NOT EXISTS profit_sek BIGINT,
  ADD COLUMN IF NOT EXISTS operating_profit_sek BIGINT,
  ADD COLUMN IF NOT EXISTS financials_period_end DATE,
  ADD COLUMN IF NOT EXISTS financials_fetched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS financials_status TEXT;

ALTER TABLE radar_companies
  DROP CONSTRAINT IF EXISTS radar_companies_financials_status_chk;
ALTER TABLE radar_companies
  ADD CONSTRAINT radar_companies_financials_status_chk
  CHECK (
    financials_status IS NULL
    OR financials_status IN ('ok', 'none', 'error')
  );

ALTER TABLE radar_companies
  DROP CONSTRAINT IF EXISTS radar_companies_financials_origin_check;
ALTER TABLE radar_companies
  ADD CONSTRAINT radar_companies_financials_origin_check
  CHECK (
    financials_origin IN (
      'unknown',
      'demo',
      'licensed',
      'scb',
      'bolagsverket'
    )
  );

CREATE INDEX IF NOT EXISTS radar_companies_financials_fetched_idx
  ON radar_companies (financials_fetched_at NULLS FIRST);

COMMIT;
