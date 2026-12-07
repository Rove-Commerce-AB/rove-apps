export type InvoiceLineType = "time" | "support" | "manual";

export type InvoiceLine = {
  id: string;
  invoiceId: string;
  sortOrder: number;
  lineType: InvoiceLineType;
  description: string;
  hours: number | null;
  rate: number | null;
  amount: number;
  sourceKey: string | null;
};

export type InvoiceCustomerBlock = {
  invoiceId: string;
  customerId: string;
  customerName: string;
  /** Optional label when a customer has several invoices this month. */
  title: string;
  /** 1-based index among this customer's invoices in the month (stable by created_at). */
  invoiceNumber: number;
  /** How many invoices this customer has in the month. */
  invoiceCount: number;
  currency: string;
  accountManagerId: string | null;
  accountManagerName: string | null;
  shouldSend: boolean;
  sent: boolean;
  note: string;
  /** Non-empty note(s) from the previous calendar month for this customer. */
  previousMonthNote: string;
  /**
   * Extra billable hours in time reports vs time lines (per rate), when the
   * customer already has time underlag. Null when no drift.
   */
  newTimeHours: number | null;
  lines: InvoiceLine[];
};

export type InvoiceMonthTotals = {
  amountExVat: number;
  supportAmount: number;
  hours: number;
  /** Amounts grouped by currency when mixed. */
  byCurrency: { currency: string; amountExVat: number; hours: number }[];
};

export type InvoiceMonthView = {
  year: number;
  month: number;
  monthLabel: string;
  customers: InvoiceCustomerBlock[];
  totals: InvoiceMonthTotals;
};

export const INVOICE_MONTH_LABELS_SV = [
  "januari",
  "februari",
  "mars",
  "april",
  "maj",
  "juni",
  "juli",
  "augusti",
  "september",
  "oktober",
  "november",
  "december",
] as const;

export function invoiceMonthLabelSv(month: number): string {
  return INVOICE_MONTH_LABELS_SV[month - 1] ?? String(month);
}

export function computeLineAmount(input: {
  lineType: InvoiceLineType;
  hours: number | null;
  rate: number | null;
  amount: number;
}): number {
  if (input.lineType === "support") {
    return roundMoney(input.amount);
  }
  if (input.hours != null && input.rate != null) {
    return roundMoney(input.hours * input.rate);
  }
  return roundMoney(input.amount);
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
