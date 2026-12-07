-- Allow multiple invoices per customer within the same month.
-- Safe to rerun.

BEGIN;

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '';

ALTER TABLE invoices
  DROP CONSTRAINT IF EXISTS invoices_customer_year_month_uidx;

CREATE INDEX IF NOT EXISTS invoices_customer_year_month_idx
  ON invoices (customer_id, year, month, created_at);

COMMIT;
