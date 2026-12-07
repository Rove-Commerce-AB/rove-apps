-- Rove Invoice app: monthly billing worksheets (sheet parity + underlag).
-- Safe to rerun. Does not grant the app to any users.

BEGIN;

INSERT INTO apps (key, name)
VALUES ('invoice', 'Invoice')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  year INTEGER NOT NULL CHECK (year >= 2000 AND year <= 3000),
  month INTEGER NOT NULL CHECK (month >= 1 AND month <= 12),
  should_send BOOLEAN NOT NULL DEFAULT false,
  sent BOOLEAN NOT NULL DEFAULT false,
  currency TEXT NOT NULL DEFAULT 'SEK',
  title TEXT NOT NULL DEFAULT '',
  internal_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Legacy: one invoice per customer/month (replaced — multiple invoices allowed).
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_customer_year_month_uidx;

-- Legacy table from early Invoice MVP (notes now live on invoices.internal_note).
DROP TABLE IF EXISTS invoice_customer_notes;

CREATE INDEX IF NOT EXISTS invoices_year_month_idx
  ON invoices (year, month);

CREATE INDEX IF NOT EXISTS invoices_customer_year_month_idx
  ON invoices (customer_id, year, month, created_at);

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON invoices;
CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON invoices
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS invoice_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  line_type TEXT NOT NULL
    CHECK (line_type IN ('time', 'support', 'manual')),
  description TEXT NOT NULL DEFAULT '',
  hours NUMERIC(14, 4),
  rate NUMERIC(14, 4),
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  -- Idempotent underlag keys, e.g. time:… or support:{contractId}
  source_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invoice_lines_invoice_idx
  ON invoice_lines (invoice_id, sort_order);

CREATE UNIQUE INDEX IF NOT EXISTS invoice_lines_invoice_source_uidx
  ON invoice_lines (invoice_id, source_key)
  WHERE source_key IS NOT NULL;

DROP TRIGGER IF EXISTS trg_invoice_lines_updated_at ON invoice_lines;
CREATE TRIGGER trg_invoice_lines_updated_at
  BEFORE UPDATE ON invoice_lines
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

COMMIT;
