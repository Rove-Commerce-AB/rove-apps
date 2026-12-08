import "server-only";

import { requireInvoiceActor } from "@/lib/invoiceActor";
import {
  deleteInvoice,
  deleteInvoiceLine,
  ensureInvoice,
  fetchCustomerNotesForMonth,
  fetchInvoiceById,
  fetchInvoiceLinesForInvoices,
  fetchInvoicesForMonth,
  fetchSupportSuggestionsForMonth,
  fetchTimeSuggestionsForMonth,
  insertInvoice,
  insertInvoiceLine,
  nextLineSortOrder,
  updateInvoiceFlags,
  updateInvoiceInternalNote,
  updateInvoiceTitle,
  updateInvoiceLine,
  withInvoiceTransaction,
} from "@/lib/invoiceQueries";
import {
  computeLineAmount,
  invoiceMonthLabelSv,
  roundMoney,
  type InvoiceCustomerBlock,
  type InvoiceLine,
  type InvoiceLineType,
  type InvoiceMonthTotals,
  type InvoiceMonthView,
} from "@/lib/invoiceTypes";

function mapLine(row: {
  id: string;
  invoice_id: string;
  sort_order: number;
  line_type: InvoiceLineType;
  description: string;
  hours: string | null;
  rate: string | null;
  amount: string;
  source_key: string | null;
}): InvoiceLine {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    sortOrder: row.sort_order,
    lineType: row.line_type,
    description: row.description,
    hours: row.hours != null ? Number(row.hours) : null,
    rate: row.rate != null ? Number(row.rate) : null,
    amount: Number(row.amount),
    sourceKey: row.source_key,
  };
}

function buildTotals(customers: InvoiceCustomerBlock[]): InvoiceMonthTotals {
  const byCurrencyMap = new Map<
    string,
    { amountExVat: number; hours: number }
  >();
  let amountExVat = 0;
  let supportAmount = 0;
  let hours = 0;

  for (const block of customers) {
    const cur = byCurrencyMap.get(block.currency) ?? {
      amountExVat: 0,
      hours: 0,
    };
    for (const line of block.lines) {
      amountExVat += line.amount;
      cur.amountExVat += line.amount;
      if (line.lineType === "support") supportAmount += line.amount;
      if (line.hours != null) {
        hours += line.hours;
        cur.hours += line.hours;
      }
    }
    byCurrencyMap.set(block.currency, cur);
  }

  return {
    amountExVat: roundMoney(amountExVat),
    supportAmount: roundMoney(supportAmount),
    hours: Math.round(hours * 100) / 100,
    byCurrency: [...byCurrencyMap.entries()].map(([currency, v]) => ({
      currency,
      amountExVat: roundMoney(v.amountExVat),
      hours: Math.round(v.hours * 100) / 100,
    })),
  };
}

export async function getInvoiceMonthView(
  year: number,
  month: number
): Promise<InvoiceMonthView> {
  await requireInvoiceActor();
  const invoices = await fetchInvoicesForMonth(year, month);
  const invoiceIds = invoices.map((i) => i.id);
  const customerIds = [...new Set(invoices.map((i) => i.customer_id))];
  const prev =
    month === 1
      ? { year: year - 1, month: 12 }
      : { year, month: month - 1 };

  const [lines, previousNotes, timeRows] = await Promise.all([
    fetchInvoiceLinesForInvoices(invoiceIds),
    fetchCustomerNotesForMonth(prev.year, prev.month, customerIds),
    fetchTimeSuggestionsForMonth(year, month),
  ]);
  const linesByInvoice = new Map<string, InvoiceLine[]>();
  for (const line of lines) {
    const list = linesByInvoice.get(line.invoice_id) ?? [];
    list.push(mapLine(line));
    linesByInvoice.set(line.invoice_id, list);
  }

  const countByCustomer = new Map<string, number>();
  const numberByInvoice = new Map<string, number>();
  for (const inv of invoices) {
    const n = (countByCustomer.get(inv.customer_id) ?? 0) + 1;
    countByCustomer.set(inv.customer_id, n);
    numberByInvoice.set(inv.id, n);
  }

  const billedHoursByCustomerRate = new Map<string, number>();
  const customersWithTimeUnderlag = new Set<string>();
  for (const inv of invoices) {
    const invLines = linesByInvoice.get(inv.id) ?? [];
    for (const line of invLines) {
      if (line.lineType !== "time" || line.rate == null) continue;
      customersWithTimeUnderlag.add(inv.customer_id);
      const key = `${inv.customer_id}|${Number(line.rate)}`;
      billedHoursByCustomerRate.set(
        key,
        (billedHoursByCustomerRate.get(key) ?? 0) + (line.hours ?? 0)
      );
    }
  }

  const newTimeHoursByCustomer = new Map<string, number>();
  for (const group of mergeTimeSuggestionsByRate(timeRows)) {
    if (!customersWithTimeUnderlag.has(group.customerId)) continue;
    const key = `${group.customerId}|${group.rate}`;
    const billed = billedHoursByCustomerRate.get(key) ?? 0;
    const extra = group.hours - billed;
    if (extra > 0.005) {
      newTimeHoursByCustomer.set(
        group.customerId,
        Math.round(
          ((newTimeHoursByCustomer.get(group.customerId) ?? 0) + extra) * 100
        ) / 100
      );
    }
  }

  const customers: InvoiceCustomerBlock[] = invoices.map((inv) => ({
    invoiceId: inv.id,
    customerId: inv.customer_id,
    customerName: inv.customer_name,
    title: inv.title ?? "",
    invoiceNumber: numberByInvoice.get(inv.id) ?? 1,
    invoiceCount: countByCustomer.get(inv.customer_id) ?? 1,
    currency: inv.currency || inv.customer_billing_currency || "SEK",
    accountManagerId: inv.account_manager_id,
    accountManagerName: inv.account_manager_name,
    shouldSend: inv.should_send,
    sent: inv.sent,
    note: inv.internal_note ?? "",
    previousMonthNote: previousNotes.get(inv.customer_id) ?? "",
    newTimeHours: newTimeHoursByCustomer.get(inv.customer_id) ?? null,
    lines: linesByInvoice.get(inv.id) ?? [],
  }));

  return {
    year,
    month,
    monthLabel: invoiceMonthLabelSv(month),
    customers,
    totals: buildTotals(customers),
  };
}

/** Idempotent key for merged time lines (same customer + rate + currency). */
function timeSourceKey(input: {
  customerId: string;
  rate: number;
  currency: string;
}): string {
  return `time:${input.customerId}:${input.rate}:${input.currency}`;
}

function supportSourceKey(contractId: string): string {
  return `support:${contractId}`;
}

function formatMergedTimeDescription(
  monthLabel: string,
  roleLabels: string[]
): string {
  const roles = [
    ...new Set(
      roleLabels
        .map((r) => r.trim())
        .filter((r) => r && r !== "Nedlagd tid")
    ),
  ].sort((a, b) => a.localeCompare(b, "sv"));
  const base = `Nedlagd tid löpande ${monthLabel}`;
  return roles.length > 0 ? `${base} (${roles.join(", ")})` : base;
}

type MergedTimeSuggestion = {
  customerId: string;
  billingCurrency: string;
  currency: string;
  rate: number;
  hours: number;
  roleLabels: string[];
};

function mergeTimeSuggestionsByRate(
  rows: {
    customer_id: string;
    billing_currency: string;
    currency: string;
    rate: string;
    hours: string;
    role_label: string;
  }[]
): MergedTimeSuggestion[] {
  const map = new Map<string, MergedTimeSuggestion>();
  for (const row of rows) {
    const rate = Number(row.rate);
    const hours = Number(row.hours);
    if (!(hours > 0) || Number.isNaN(rate)) continue;
    const currency = row.currency || row.billing_currency || "SEK";
    const key = `${row.customer_id}|${rate}|${currency}`;
    const existing = map.get(key);
    if (existing) {
      existing.hours += hours;
      existing.roleLabels.push(row.role_label);
    } else {
      map.set(key, {
        customerId: row.customer_id,
        billingCurrency: row.billing_currency,
        currency,
        rate,
        hours,
        roleLabels: [row.role_label],
      });
    }
  }
  return [...map.values()].map((g) => ({
    ...g,
    hours: Math.round(g.hours * 10000) / 10000,
  }));
}

/** Create missing invoices and append underlag lines (time + support) without duplicating source_key. */
export async function suggestInvoiceUnderlag(
  year: number,
  month: number
): Promise<{ addedLines: number; createdInvoices: number }> {
  const actor = await requireInvoiceActor();
  void actor;
  const monthLabel = invoiceMonthLabelSv(month);
  const [timeRows, supportRows, existing] = await Promise.all([
    fetchTimeSuggestionsForMonth(year, month),
    fetchSupportSuggestionsForMonth(year, month),
    fetchInvoicesForMonth(year, month),
  ]);

  // Suggest targets the earliest invoice per customer; underlag is unique per customer.
  const existingByCustomer = new Map<string, string>();
  for (const inv of existing) {
    if (!existingByCustomer.has(inv.customer_id)) {
      existingByCustomer.set(inv.customer_id, inv.id);
    }
  }
  const invoiceIdsByCustomer = new Map<string, string[]>();
  for (const inv of existing) {
    const list = invoiceIdsByCustomer.get(inv.customer_id) ?? [];
    list.push(inv.id);
    invoiceIdsByCustomer.set(inv.customer_id, list);
  }
  const existingLines = await fetchInvoiceLinesForInvoices(
    existing.map((i) => i.id)
  );
  const sourceKeysByInvoice = new Map<string, Set<string>>();
  const timeRatesByInvoice = new Map<string, Set<number>>();
  const sourceKeysByCustomer = new Map<string, Set<string>>();
  const timeRatesByCustomer = new Map<string, Set<number>>();
  const invoiceCustomer = new Map(
    existing.map((i) => [i.id, i.customer_id] as const)
  );
  for (const line of existingLines) {
    const customerId = invoiceCustomer.get(line.invoice_id);
    if (line.source_key) {
      const set = sourceKeysByInvoice.get(line.invoice_id) ?? new Set();
      set.add(line.source_key);
      sourceKeysByInvoice.set(line.invoice_id, set);
      if (customerId) {
        const cset = sourceKeysByCustomer.get(customerId) ?? new Set();
        cset.add(line.source_key);
        sourceKeysByCustomer.set(customerId, cset);
      }
    }
    if (line.line_type === "time" && line.rate != null) {
      const rates = timeRatesByInvoice.get(line.invoice_id) ?? new Set();
      rates.add(Number(line.rate));
      timeRatesByInvoice.set(line.invoice_id, rates);
      if (customerId) {
        const crates = timeRatesByCustomer.get(customerId) ?? new Set();
        crates.add(Number(line.rate));
        timeRatesByCustomer.set(customerId, crates);
      }
    }
  }

  const mergedTime = mergeTimeSuggestionsByRate(timeRows);

  let addedLines = 0;
  let createdInvoices = 0;

  await withInvoiceTransaction(async (client) => {
    const ensure = async (customerId: string, currency: string) => {
      let invoiceId = existingByCustomer.get(customerId);
      if (!invoiceId) {
        invoiceId = await ensureInvoice({
          customerId,
          year,
          month,
          currency,
          client,
        });
        existingByCustomer.set(customerId, invoiceId);
        invoiceIdsByCustomer.set(customerId, [invoiceId]);
        sourceKeysByInvoice.set(invoiceId, new Set());
        timeRatesByInvoice.set(invoiceId, new Set());
        sourceKeysByCustomer.set(customerId, new Set());
        timeRatesByCustomer.set(customerId, new Set());
        createdInvoices += 1;
      }
      return invoiceId;
    };

    for (const group of mergedTime) {
      const sourceKey = timeSourceKey({
        customerId: group.customerId,
        rate: group.rate,
        currency: group.currency,
      });
      const invoiceId = await ensure(group.customerId, group.currency);
      const keys = sourceKeysByInvoice.get(invoiceId) ?? new Set();
      const rates = timeRatesByInvoice.get(invoiceId) ?? new Set();
      const customerKeys =
        sourceKeysByCustomer.get(group.customerId) ?? new Set();
      const customerRates =
        timeRatesByCustomer.get(group.customerId) ?? new Set();
      // Skip if underlag already exists on any invoice for this customer.
      if (
        customerKeys.has(sourceKey) ||
        customerRates.has(group.rate) ||
        keys.has(sourceKey) ||
        rates.has(group.rate)
      ) {
        continue;
      }
      const sortOrder = await nextLineSortOrder(invoiceId, client);
      const description = formatMergedTimeDescription(
        monthLabel,
        group.roleLabels
      );
      await insertInvoiceLine({
        invoiceId,
        sortOrder,
        lineType: "time",
        description,
        hours: group.hours,
        rate: group.rate,
        amount: computeLineAmount({
          lineType: "time",
          hours: group.hours,
          rate: group.rate,
          amount: 0,
        }),
        sourceKey,
        client,
      });
      keys.add(sourceKey);
      rates.add(group.rate);
      customerKeys.add(sourceKey);
      customerRates.add(group.rate);
      sourceKeysByInvoice.set(invoiceId, keys);
      timeRatesByInvoice.set(invoiceId, rates);
      sourceKeysByCustomer.set(group.customerId, customerKeys);
      timeRatesByCustomer.set(group.customerId, customerRates);
      addedLines += 1;
    }

    for (const row of supportRows) {
      const amount = Number(row.value_amount ?? 0);
      if (!(amount > 0)) continue;
      const currency = row.value_currency || row.billing_currency || "SEK";
      const sourceKey = supportSourceKey(row.contract_id);
      const invoiceId = await ensure(row.customer_id, currency);
      const keys = sourceKeysByInvoice.get(invoiceId) ?? new Set();
      const customerKeys =
        sourceKeysByCustomer.get(row.customer_id) ?? new Set();
      if (customerKeys.has(sourceKey) || keys.has(sourceKey)) continue;
      const sortOrder = await nextLineSortOrder(invoiceId, client);
      await insertInvoiceLine({
        invoiceId,
        sortOrder,
        lineType: "support",
        description: "Supportavtal",
        hours: null,
        rate: null,
        amount,
        sourceKey,
        client,
      });
      keys.add(sourceKey);
      customerKeys.add(sourceKey);
      sourceKeysByInvoice.set(invoiceId, keys);
      sourceKeysByCustomer.set(row.customer_id, customerKeys);
      addedLines += 1;
    }
  });

  return { addedLines, createdInvoices };
}

export async function setInvoiceShouldSend(
  invoiceId: string,
  shouldSend: boolean
): Promise<void> {
  await requireInvoiceActor();
  await updateInvoiceFlags({ invoiceId, shouldSend });
}

export async function setInvoiceSent(
  invoiceId: string,
  sent: boolean
): Promise<void> {
  await requireInvoiceActor();
  await updateInvoiceFlags({ invoiceId, sent });
}

export async function saveInvoiceInternalNote(
  invoiceId: string,
  note: string
): Promise<void> {
  await requireInvoiceActor();
  await updateInvoiceInternalNote({ invoiceId, note });
}

export async function saveInvoiceTitle(
  invoiceId: string,
  title: string
): Promise<void> {
  await requireInvoiceActor();
  await updateInvoiceTitle({ invoiceId, title: title.trim() });
}

/** Create an additional invoice for a customer that already has one this month. */
export async function addInvoiceForCustomer(input: {
  customerId: string;
  year: number;
  month: number;
  title?: string;
}): Promise<string> {
  await requireInvoiceActor();
  const { fetchCustomerBillingCurrency } = await import("@/lib/invoiceQueries");
  const currency = await fetchCustomerBillingCurrency(input.customerId);
  return insertInvoice({
    customerId: input.customerId,
    year: input.year,
    month: input.month,
    currency,
    title: input.title,
  });
}

/**
 * Copy an invoice to the next calendar month as a new invoice.
 * Hours are cleared (amount recalculated); fixed-amount lines keep amount.
 * Always creates a new invoice (does not merge into an existing one).
 */
export async function copyInvoiceToNextMonth(invoiceId: string): Promise<{
  newInvoiceId: string;
  year: number;
  month: number;
  linesCopied: number;
}> {
  await requireInvoiceActor();
  const source = await fetchInvoiceById(invoiceId);
  if (!source) throw new Error("Invoice not found");

  const nextMonth =
    source.month === 12
      ? { year: source.year + 1, month: 1 }
      : { year: source.year, month: source.month + 1 };

  const sourceLines = await fetchInvoiceLinesForInvoices([invoiceId]);

  const newInvoiceId = await withInvoiceTransaction(async (client) => {
    const id = await insertInvoice({
      customerId: source.customer_id,
      year: nextMonth.year,
      month: nextMonth.month,
      currency: source.currency,
      title: source.title,
      client,
    });

    for (const line of sourceLines) {
      const lineType = line.line_type;
      const rate = line.rate != null ? Number(line.rate) : null;
      const sourceHours = line.hours != null ? Number(line.hours) : null;
      const sourceAmount = Number(line.amount);

      // Rate-based lines: clear hours. Fixed-amount lines (no hours basis): keep amount.
      const clearsHours =
        sourceHours != null ||
        (rate != null && lineType !== "support");
      const hours = clearsHours ? 0 : null;
      const amount = clearsHours
        ? computeLineAmount({
            lineType,
            hours: 0,
            rate,
            amount: 0,
          })
        : sourceAmount;

      await insertInvoiceLine({
        invoiceId: id,
        sortOrder: line.sort_order,
        lineType,
        description: line.description,
        hours,
        rate,
        amount,
        sourceKey: line.source_key,
        client,
      });
    }

    return id;
  });

  return {
    newInvoiceId,
    year: nextMonth.year,
    month: nextMonth.month,
    linesCopied: sourceLines.length,
  };
}

export async function addManualInvoiceLine(input: {
  invoiceId: string;
  description?: string;
  hours?: number | null;
  rate?: number | null;
}): Promise<string> {
  await requireInvoiceActor();
  const sortOrder = await nextLineSortOrder(input.invoiceId);
  const hours = input.hours ?? 0;
  const rate = input.rate ?? 0;
  return insertInvoiceLine({
    invoiceId: input.invoiceId,
    sortOrder,
    lineType: "manual",
    description: input.description?.trim() ?? "",
    hours,
    rate,
    amount: computeLineAmount({
      lineType: "manual",
      hours,
      rate,
      amount: 0,
    }),
    sourceKey: null,
  });
}

export async function saveInvoiceLine(input: {
  lineId: string;
  description?: string;
  hours?: number | null;
  rate?: number | null;
  amount?: number;
  lineType?: InvoiceLineType;
}): Promise<InvoiceLine | null> {
  await requireInvoiceActor();
  const row = await updateInvoiceLine(input);
  return row ? mapLine(row) : null;
}

export async function removeInvoiceLine(lineId: string): Promise<void> {
  await requireInvoiceActor();
  const ok = await deleteInvoiceLine(lineId);
  if (!ok) throw new Error("Line not found");
}

export async function removeInvoice(invoiceId: string): Promise<void> {
  await requireInvoiceActor();
  const ok = await deleteInvoice(invoiceId);
  if (!ok) throw new Error("Invoice not found");
}

export async function addCustomerToMonth(input: {
  customerId: string;
  year: number;
  month: number;
}): Promise<string> {
  await requireInvoiceActor();
  const { fetchCustomerBillingCurrency } = await import("@/lib/invoiceQueries");
  const currency = await fetchCustomerBillingCurrency(input.customerId);
  return ensureInvoice({
    customerId: input.customerId,
    year: input.year,
    month: input.month,
    currency,
  });
}
