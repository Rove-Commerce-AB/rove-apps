"use server";

import {
  addCustomerToMonth,
  addInvoiceForCustomer,
  addManualInvoiceLine,
  copyInvoiceToNextMonth,
  getInvoiceMonthView,
  removeInvoice,
  removeInvoiceLine,
  saveInvoiceInternalNote,
  saveInvoiceLine,
  saveInvoiceTitle,
  setInvoiceSent,
  setInvoiceShouldSend,
  suggestInvoiceUnderlag,
} from "@/lib/invoice";
import type { InvoiceLineType } from "@/lib/invoiceTypes";

export async function loadInvoiceMonthAction(year: number, month: number) {
  return getInvoiceMonthView(year, month);
}

export async function suggestInvoiceUnderlagAction(
  year: number,
  month: number
) {
  try {
    const result = await suggestInvoiceUnderlag(year, month);
    const view = await getInvoiceMonthView(year, month);
    return { ok: true as const, ...result, view };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not suggest lines",
    };
  }
}

export async function setInvoiceShouldSendAction(
  invoiceId: string,
  shouldSend: boolean,
  year: number,
  month: number
) {
  try {
    await setInvoiceShouldSend(invoiceId, shouldSend);
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Update failed",
    };
  }
}

export async function setInvoiceSentAction(
  invoiceId: string,
  sent: boolean,
  year: number,
  month: number
) {
  try {
    await setInvoiceSent(invoiceId, sent);
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Update failed",
    };
  }
}

export async function saveInvoiceInternalNoteAction(
  invoiceId: string,
  note: string,
  year: number,
  month: number
) {
  try {
    await saveInvoiceInternalNote(invoiceId, note);
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not save note",
    };
  }
}

export async function addManualInvoiceLineAction(
  invoiceId: string,
  year: number,
  month: number,
  input?: {
    description?: string;
    hours?: number | null;
    rate?: number | null;
  }
) {
  try {
    await addManualInvoiceLine({
      invoiceId,
      description: input?.description,
      hours: input?.hours,
      rate: input?.rate,
    });
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not add line",
    };
  }
}

export async function saveInvoiceLineAction(
  input: {
    lineId: string;
    description?: string;
    hours?: number | null;
    rate?: number | null;
    amount?: number;
    lineType?: InvoiceLineType;
  },
  year: number,
  month: number
) {
  try {
    await saveInvoiceLine(input);
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not save line",
    };
  }
}

export async function removeInvoiceLineAction(
  lineId: string,
  year: number,
  month: number
) {
  try {
    await removeInvoiceLine(lineId);
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not remove line",
    };
  }
}

export async function removeInvoiceAction(
  invoiceId: string,
  year: number,
  month: number
) {
  try {
    await removeInvoice(invoiceId);
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not remove invoice",
    };
  }
}

export async function addCustomerToMonthAction(
  customerId: string,
  year: number,
  month: number
) {
  try {
    await addCustomerToMonth({ customerId, year, month });
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not add customer",
    };
  }
}

export async function addInvoiceForCustomerAction(
  customerId: string,
  year: number,
  month: number,
  title?: string
) {
  try {
    await addInvoiceForCustomer({ customerId, year, month, title });
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not add invoice",
    };
  }
}

export async function saveInvoiceTitleAction(
  invoiceId: string,
  title: string,
  year: number,
  month: number
) {
  try {
    await saveInvoiceTitle(invoiceId, title);
    return { ok: true as const, view: await getInvoiceMonthView(year, month) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Could not save title",
    };
  }
}

export async function copyInvoiceToNextMonthAction(
  invoiceId: string,
  year: number,
  month: number
) {
  try {
    const result = await copyInvoiceToNextMonth(invoiceId);
    return {
      ok: true as const,
      ...result,
      view: await getInvoiceMonthView(year, month),
    };
  } catch (error) {
    return {
      ok: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Could not copy invoice to next month",
    };
  }
}
