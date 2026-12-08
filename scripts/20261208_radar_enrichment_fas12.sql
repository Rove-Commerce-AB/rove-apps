-- Fas 1/2: domain source=search, scan_error (idempotent), contacts from HTML/Gemini
ALTER TABLE radar_domains
  ADD COLUMN IF NOT EXISTS scan_error TEXT;

ALTER TABLE radar_domains
  DROP CONSTRAINT IF EXISTS radar_domains_source_check;

ALTER TABLE radar_domains
  ADD CONSTRAINT radar_domains_source_check
  CHECK (source IN ('manual', 'customer', 'import', 'demo', 'lookup', 'search'));

CREATE TABLE IF NOT EXISTS radar_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES radar_companies (id) ON DELETE CASCADE,
  name TEXT,
  title TEXT,
  email TEXT,
  phone TEXT,
  source TEXT NOT NULL DEFAULT 'gemini_html'
    CHECK (source IN ('gemini_html', 'mailto', 'manual')),
  confidence REAL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS radar_contacts_company_email_uidx
  ON radar_contacts (company_id, lower(email))
  WHERE email IS NOT NULL AND length(trim(email)) > 0;

CREATE INDEX IF NOT EXISTS radar_contacts_company_idx
  ON radar_contacts (company_id);

DROP TRIGGER IF EXISTS trg_radar_contacts_updated_at ON radar_contacts;
CREATE TRIGGER trg_radar_contacts_updated_at
  BEFORE UPDATE ON radar_contacts
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
