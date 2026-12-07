-- Move internal notes from per-customer to per invoice month.
-- Safe to rerun.

BEGIN;

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS internal_note TEXT NOT NULL DEFAULT '';

-- Preserve any existing customer notes onto invoice rows that already exist.
UPDATE invoices i
SET internal_note = n.note
FROM invoice_customer_notes n
WHERE n.customer_id = i.customer_id
  AND COALESCE(TRIM(n.note), '') <> ''
  AND COALESCE(TRIM(i.internal_note), '') = '';

DROP TABLE IF EXISTS invoice_customer_notes;

COMMIT;
