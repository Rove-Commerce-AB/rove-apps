import "server-only";

import { cloudSqlPool, withCloudSqlTransaction } from "@/lib/cloudSqlPool";
import type { PoolClient } from "pg";
import {
  computeLineAmount,
  type InvoiceLineType,
} from "@/lib/invoiceTypes";
import { parseBillingCurrency } from "@/lib/currency";

export type InvoiceRow = {
  id: string;
  customer_id: string;
  year: number;
  month: number;
  should_send: boolean;
  sent: boolean;
  currency: string;
  title: string;
  internal_note: string;
  created_at: string;
};

export type InvoiceLineRow = {
  id: string;
  invoice_id: string;
  sort_order: number;
  line_type: InvoiceLineType;
  description: string;
  hours: string | null;
  rate: string | null;
  amount: string;
  source_key: string | null;
};

function monthRange(year: number, month: number): { start: string; end: string } {
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 0);
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { start: ymd(start), end: ymd(end) };
}

export async function fetchInvoicesForMonth(
  year: number,
  month: number
): Promise<
  (InvoiceRow & {
    customer_name: string;
    customer_billing_currency: string;
    account_manager_id: string | null;
    account_manager_name: string | null;
  })[]
> {
  const { rows } = await cloudSqlPool.query<
    InvoiceRow & {
      customer_name: string;
      customer_billing_currency: string;
      account_manager_id: string | null;
      account_manager_name: string | null;
    }
  >(
    `SELECT i.id, i.customer_id, i.year, i.month, i.should_send, i.sent, i.currency,
            i.title, i.internal_note, i.created_at::text,
            c.name AS customer_name,
            COALESCE(c.billing_currency, 'SEK') AS customer_billing_currency,
            c.account_manager_id,
            am.name AS account_manager_name
     FROM invoices i
     JOIN customers c ON c.id = i.customer_id
     LEFT JOIN consultants am ON am.id = c.account_manager_id
     WHERE i.year = $1 AND i.month = $2
     ORDER BY c.name ASC, i.created_at ASC`,
    [year, month]
  );
  return rows;
}

export async function fetchInvoiceById(
  invoiceId: string
): Promise<InvoiceRow | null> {
  const { rows } = await cloudSqlPool.query<InvoiceRow>(
    `SELECT id, customer_id, year, month, should_send, sent, currency,
            title, internal_note, created_at::text
     FROM invoices
     WHERE id = $1::uuid`,
    [invoiceId]
  );
  return rows[0] ?? null;
}

export async function fetchInvoiceLinesForInvoices(
  invoiceIds: string[]
): Promise<InvoiceLineRow[]> {
  if (invoiceIds.length === 0) return [];
  const { rows } = await cloudSqlPool.query<InvoiceLineRow>(
    `SELECT id, invoice_id, sort_order, line_type, description,
            hours::text, rate::text, amount::text, source_key
     FROM invoice_lines
     WHERE invoice_id = ANY($1::uuid[])
     ORDER BY sort_order ASC, created_at ASC`,
    [invoiceIds]
  );
  return rows;
}

/** Non-empty internal notes for customers in a given month (joined if several invoices). */
export async function fetchCustomerNotesForMonth(
  year: number,
  month: number,
  customerIds: string[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (customerIds.length === 0) return map;
  const { rows } = await cloudSqlPool.query<{
    customer_id: string;
    note: string;
  }>(
    `SELECT customer_id,
            string_agg(TRIM(internal_note), E'\n\n' ORDER BY created_at)
              AS note
     FROM invoices
     WHERE year = $1
       AND month = $2
       AND customer_id = ANY($3::uuid[])
       AND TRIM(internal_note) <> ''
     GROUP BY customer_id`,
    [year, month, customerIds]
  );
  for (const row of rows) {
    map.set(row.customer_id, row.note);
  }
  return map;
}

export async function updateInvoiceInternalNote(input: {
  invoiceId: string;
  note: string;
}): Promise<void> {
  await cloudSqlPool.query(
    `UPDATE invoices SET internal_note = $2 WHERE id = $1::uuid`,
    [input.invoiceId, input.note]
  );
}

export async function updateInvoiceTitle(input: {
  invoiceId: string;
  title: string;
}): Promise<void> {
  await cloudSqlPool.query(
    `UPDATE invoices SET title = $2 WHERE id = $1::uuid`,
    [input.invoiceId, input.title]
  );
}

/** First invoice for customer+month, or create one. */
export async function ensureInvoice(input: {
  customerId: string;
  year: number;
  month: number;
  currency: string;
  client?: PoolClient;
}): Promise<string> {
  const q = input.client ?? cloudSqlPool;
  const existing = await q.query<{ id: string }>(
    `SELECT id FROM invoices
     WHERE customer_id = $1::uuid AND year = $2 AND month = $3
     ORDER BY created_at ASC
     LIMIT 1`,
    [input.customerId, input.year, input.month]
  );
  if (existing.rows[0]) return existing.rows[0].id;
  return insertInvoice(input);
}

/** Always create a new invoice (allows several per customer/month). */
export async function insertInvoice(input: {
  customerId: string;
  year: number;
  month: number;
  currency: string;
  title?: string;
  client?: PoolClient;
}): Promise<string> {
  const q = input.client ?? cloudSqlPool;
  const { rows } = await q.query<{ id: string }>(
    `INSERT INTO invoices (customer_id, year, month, currency, title)
     VALUES ($1::uuid, $2, $3, $4, $5)
     RETURNING id`,
    [
      input.customerId,
      input.year,
      input.month,
      input.currency,
      input.title?.trim() ?? "",
    ]
  );
  return rows[0]!.id;
}

export async function updateInvoiceFlags(input: {
  invoiceId: string;
  shouldSend?: boolean;
  sent?: boolean;
}): Promise<void> {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  if (input.shouldSend !== undefined) {
    sets.push(`should_send = $${i++}`);
    values.push(input.shouldSend);
  }
  if (input.sent !== undefined) {
    sets.push(`sent = $${i++}`);
    values.push(input.sent);
  }
  if (sets.length === 0) return;
  values.push(input.invoiceId);
  await cloudSqlPool.query(
    `UPDATE invoices SET ${sets.join(", ")} WHERE id = $${i}::uuid`,
    values
  );
}

export async function insertInvoiceLine(input: {
  invoiceId: string;
  sortOrder: number;
  lineType: InvoiceLineType;
  description: string;
  hours: number | null;
  rate: number | null;
  amount: number;
  sourceKey?: string | null;
  client?: PoolClient;
}): Promise<string> {
  const q = input.client ?? cloudSqlPool;
  const amount = computeLineAmount({
    lineType: input.lineType,
    hours: input.hours,
    rate: input.rate,
    amount: input.amount,
  });
  const { rows } = await q.query<{ id: string }>(
    `INSERT INTO invoice_lines (
       invoice_id, sort_order, line_type, description, hours, rate, amount, source_key
     ) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      input.invoiceId,
      input.sortOrder,
      input.lineType,
      input.description,
      input.hours,
      input.rate,
      amount,
      input.sourceKey ?? null,
    ]
  );
  return rows[0]!.id;
}

export async function updateInvoiceLine(input: {
  lineId: string;
  description?: string;
  hours?: number | null;
  rate?: number | null;
  amount?: number;
  lineType?: InvoiceLineType;
}): Promise<InvoiceLineRow | null> {
  const { rows: existing } = await cloudSqlPool.query<InvoiceLineRow>(
    `SELECT id, invoice_id, sort_order, line_type, description,
            hours::text, rate::text, amount::text, source_key
     FROM invoice_lines WHERE id = $1::uuid`,
    [input.lineId]
  );
  const row = existing[0];
  if (!row) return null;

  const lineType = input.lineType ?? row.line_type;
  const hours =
    input.hours !== undefined
      ? input.hours
      : row.hours != null
        ? Number(row.hours)
        : null;
  const rate =
    input.rate !== undefined
      ? input.rate
      : row.rate != null
        ? Number(row.rate)
        : null;
  const amountInput =
    input.amount !== undefined ? input.amount : Number(row.amount);
  const amount = computeLineAmount({
    lineType,
    hours,
    rate,
    amount: amountInput,
  });
  const description =
    input.description !== undefined ? input.description : row.description;

  const { rows } = await cloudSqlPool.query<InvoiceLineRow>(
    `UPDATE invoice_lines SET
       line_type = $2,
       description = $3,
       hours = $4,
       rate = $5,
       amount = $6
     WHERE id = $1::uuid
     RETURNING id, invoice_id, sort_order, line_type, description,
               hours::text, rate::text, amount::text, source_key`,
    [input.lineId, lineType, description, hours, rate, amount]
  );
  return rows[0] ?? null;
}

export async function deleteInvoiceLine(lineId: string): Promise<boolean> {
  const { rowCount } = await cloudSqlPool.query(
    `DELETE FROM invoice_lines WHERE id = $1::uuid`,
    [lineId]
  );
  return (rowCount ?? 0) > 0;
}

/** Deletes invoice and cascaded lines. */
export async function deleteInvoice(invoiceId: string): Promise<boolean> {
  const { rowCount } = await cloudSqlPool.query(
    `DELETE FROM invoices WHERE id = $1::uuid`,
    [invoiceId]
  );
  return (rowCount ?? 0) > 0;
}

export async function nextLineSortOrder(
  invoiceId: string,
  client?: PoolClient
): Promise<number> {
  const q = client ?? cloudSqlPool;
  const { rows } = await q.query<{ next: number }>(
    `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next
     FROM invoice_lines WHERE invoice_id = $1::uuid`,
    [invoiceId]
  );
  return rows[0]?.next ?? 0;
}

export type TimeSuggestRow = {
  customer_id: string;
  customer_name: string;
  billing_currency: string;
  role_label: string;
  rate: string;
  currency: string;
  hours: string;
};

/** Billable time suggestions: exclude absence projects; use PM-edited hours when set. */
export async function fetchTimeSuggestionsForMonth(
  year: number,
  month: number
): Promise<TimeSuggestRow[]> {
  const { start, end } = monthRange(year, month);
  const { rows } = await cloudSqlPool.query<TimeSuggestRow>(
    `SELECT
       e.customer_id,
       c.name AS customer_name,
       COALESCE(c.billing_currency, 'SEK') AS billing_currency,
       COALESCE(NULLIF(TRIM(e.role_name_snapshot), ''), 'Nedlagd tid') AS role_label,
       COALESCE(e.rate_snapshot, 0)::text AS rate,
       COALESCE(NULLIF(TRIM(e.currency_snapshot), ''), c.billing_currency, 'SEK') AS currency,
       SUM(COALESCE(e.pm_edited_hours, e.hours))::text AS hours
     FROM time_report_entries e
     JOIN customers c ON c.id = e.customer_id
     JOIN projects p ON p.id = e.project_id
     WHERE e.entry_date >= $1::date
       AND e.entry_date <= $2::date
       AND COALESCE(p.type, 'customer') <> 'absence'
       AND COALESCE(c.is_internal, false) = false
       AND COALESCE(c.is_active, true) = true
     GROUP BY
       e.customer_id,
       c.name,
       c.billing_currency,
       COALESCE(NULLIF(TRIM(e.role_name_snapshot), ''), 'Nedlagd tid'),
       e.rate_snapshot,
       COALESCE(NULLIF(TRIM(e.currency_snapshot), ''), c.billing_currency, 'SEK')
     HAVING SUM(COALESCE(e.pm_edited_hours, e.hours)) > 0
     ORDER BY c.name, 4, e.rate_snapshot`,
    [start, end]
  );
  return rows;
}

export type SupportSuggestRow = {
  contract_id: string;
  customer_id: string;
  customer_name: string;
  billing_currency: string;
  tier_code: string;
  value_amount: string | null;
  value_currency: string;
};

export async function fetchSupportSuggestionsForMonth(
  year: number,
  month: number
): Promise<SupportSuggestRow[]> {
  // Active support covering any day in the billing month.
  const { start, end } = monthRange(year, month);
  const { rows } = await cloudSqlPool.query<SupportSuggestRow>(
    `SELECT
       sc.id AS contract_id,
       sc.customer_id,
       c.name AS customer_name,
       COALESCE(c.billing_currency, 'SEK') AS billing_currency,
       sc.tier_code,
       sc.value_amount::text,
       sc.value_currency
     FROM support_contracts sc
     JOIN customers c ON c.id = sc.customer_id
     WHERE sc.active
       AND COALESCE(c.is_internal, false) = false
       AND COALESCE(c.is_active, true) = true
       AND (sc.starts_on IS NULL OR sc.starts_on <= $2::date)
       AND (sc.ends_on IS NULL OR sc.ends_on >= $1::date)
       AND sc.value_amount IS NOT NULL
       AND sc.value_amount > 0
     ORDER BY c.name`,
    [start, end]
  );
  return rows;
}

export async function fetchCustomerBillingCurrency(
  customerId: string
): Promise<string> {
  const { rows } = await cloudSqlPool.query<{ billing_currency: string }>(
    `SELECT COALESCE(billing_currency, 'SEK') AS billing_currency
     FROM customers WHERE id = $1::uuid`,
    [customerId]
  );
  return parseBillingCurrency(rows[0]?.billing_currency);
}

export async function withInvoiceTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return withCloudSqlTransaction("invoice", async (client) => fn(client));
}

export { parseBillingCurrency };
