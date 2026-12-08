"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  CopyPlus,
  Mail,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  ActionPopover,
  Button,
  ConfirmModal,
  Dialog,
  PageHeader,
} from "@/components/ui";
import {
  InvoiceFilterChips,
  InvoiceViewControls,
  type InvoiceStatusFilter,
} from "@/components/invoice/InvoiceViewControls";
import {
  addCustomerToMonthAction,
  addInvoiceForCustomerAction,
  addManualInvoiceLineAction,
  copyInvoiceToNextMonthAction,
  removeInvoiceAction,
  removeInvoiceLineAction,
  saveInvoiceInternalNoteAction,
  saveInvoiceLineAction,
  saveInvoiceTitleAction,
  setInvoiceSentAction,
  setInvoiceShouldSendAction,
  suggestInvoiceUnderlagAction,
} from "@/app/(app)/invoice/actions";
import type { InvoiceMonthView } from "@/lib/invoiceTypes";
import {
  computeLineAmount,
  invoiceMonthLabelSv,
  roundMoney,
} from "@/lib/invoiceTypes";
import { ROUTES } from "@/lib/routes";

type CustomerOption = { id: string; name: string };

type CustomerRoleOption = {
  customerId: string;
  id: string;
  name: string;
  rate: number;
  currency: string;
};

type Props = {
  initialView: InvoiceMonthView;
  customers: CustomerOption[];
  customerRoles: CustomerRoleOption[];
};

function monthHref(year: number, month: number) {
  return `${ROUTES.invoice}/${year}/${String(month).padStart(2, "0")}`;
}

function shiftMonth(year: number, month: number, delta: number) {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

function formatMoney(value: number, currency: string) {
  return `${value.toLocaleString("sv-SE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

function formatHours(value: number) {
  return value.toLocaleString("sv-SE", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

const cellInputClass =
  "h-7 w-full rounded border border-transparent bg-transparent px-1 text-[12px] hover:border-border-form focus:border-border-form focus:outline-none";

const quietNavClass =
  "rounded-sm p-1 text-text-primary opacity-80 hover:bg-bg-muted hover:opacity-100";

const quietActionClass =
  "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] text-text-secondary transition-colors hover:bg-bg-muted hover:text-text-primary disabled:pointer-events-none disabled:opacity-50";

export function InvoiceMonthClient({
  initialView,
  customers,
  customerRoles,
}: Props) {
  const [view, setView] = useState(initialView);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<ReactNode>(null);
  const [pending, startTransition] = useTransition();
  const [customerFilterIds, setCustomerFilterIds] = useState<string[]>([]);
  const [accountManagerFilterIds, setAccountManagerFilterIds] = useState<
    string[]
  >([]);
  const [statusFilters, setStatusFilters] = useState<InvoiceStatusFilter[]>(
    []
  );
  const [addCustomerQuery, setAddCustomerQuery] = useState("");

  const missingCustomers = useMemo(() => {
    const have = new Set(view.customers.map((c) => c.customerId));
    return customers.filter((c) => !have.has(c.id));
  }, [customers, view.customers]);

  const addCustomerMatches = useMemo(() => {
    const q = addCustomerQuery.trim().toLowerCase();
    if (!q) return missingCustomers.slice(0, 12);
    return missingCustomers
      .filter((c) => c.name.toLowerCase().includes(q))
      .slice(0, 12);
  }, [addCustomerQuery, missingCustomers]);

  const newTimeSummary = useMemo(() => {
    const byCustomer = new Map<string, number>();
    for (const c of view.customers) {
      if (c.newTimeHours == null || c.newTimeHours <= 0) continue;
      if (!byCustomer.has(c.customerId)) {
        byCustomer.set(c.customerId, c.newTimeHours);
      }
    }
    const customers = byCustomer.size;
    const hours = [...byCustomer.values()].reduce((s, h) => s + h, 0);
    return {
      customers,
      hours: Math.round(hours * 100) / 100,
    };
  }, [view.customers]);

  const filterCustomerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of view.customers) {
      map.set(c.customerId, c.customerName);
    }
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "sv"));
  }, [view.customers]);

  const accountManagerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const block of view.customers) {
      if (block.accountManagerId && block.accountManagerName) {
        map.set(block.accountManagerId, block.accountManagerName);
      }
    }
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "sv"));
  }, [view.customers]);

  const rolesByCustomer = useMemo(() => {
    const map = new Map<string, CustomerRoleOption[]>();
    for (const role of customerRoles) {
      const list = map.get(role.customerId) ?? [];
      list.push(role);
      map.set(role.customerId, list);
    }
    for (const [id, list] of map) {
      list.sort((a, b) => a.name.localeCompare(b.name, "sv"));
      map.set(id, list);
    }
    return map;
  }, [customerRoles]);

  const filterProps = {
    customers: filterCustomerOptions,
    accountManagers: accountManagerOptions,
    customerFilterIds,
    onCustomerFilterChange: setCustomerFilterIds,
    accountManagerFilterIds,
    onAccountManagerFilterChange: setAccountManagerFilterIds,
    statusFilters,
    onStatusFiltersChange: setStatusFilters,
  };

  const filteredCustomers = useMemo(() => {
    return view.customers.filter((block) => {
      if (
        customerFilterIds.length > 0 &&
        !customerFilterIds.includes(block.customerId)
      ) {
        return false;
      }
      if (accountManagerFilterIds.length > 0) {
        if (
          !block.accountManagerId ||
          !accountManagerFilterIds.includes(block.accountManagerId)
        ) {
          return false;
        }
      }
      if (statusFilters.length > 0) {
        const matchToSend =
          statusFilters.includes("toSend") && block.shouldSend;
        const matchSent = statusFilters.includes("sent") && block.sent;
        if (!matchToSend && !matchSent) return false;
      }
      return true;
    });
  }, [
    view.customers,
    customerFilterIds,
    accountManagerFilterIds,
    statusFilters,
  ]);

  const filteredTotals = useMemo(() => {
    let amountExVat = 0;
    let supportAmount = 0;
    let toSendAmount = 0;
    let sentAmount = 0;
    let hours = 0;
    const byCurrencyMap = new Map<
      string,
      {
        amountExVat: number;
        toSendAmount: number;
        sentAmount: number;
        hours: number;
      }
    >();
    for (const block of filteredCustomers) {
      const cur = byCurrencyMap.get(block.currency) ?? {
        amountExVat: 0,
        toSendAmount: 0,
        sentAmount: 0,
        hours: 0,
      };
      let blockAmount = 0;
      for (const line of block.lines) {
        amountExVat += line.amount;
        blockAmount += line.amount;
        cur.amountExVat += line.amount;
        if (line.lineType === "support") supportAmount += line.amount;
        if (line.hours != null) {
          hours += line.hours;
          cur.hours += line.hours;
        }
      }
      if (block.shouldSend) {
        toSendAmount += blockAmount;
        cur.toSendAmount += blockAmount;
      }
      if (block.sent) {
        sentAmount += blockAmount;
        cur.sentAmount += blockAmount;
      }
      byCurrencyMap.set(block.currency, cur);
    }
    return {
      amountExVat: roundMoney(amountExVat),
      supportAmount: roundMoney(supportAmount),
      toSendAmount: roundMoney(toSendAmount),
      sentAmount: roundMoney(sentAmount),
      hours: Math.round(hours * 100) / 100,
      byCurrency: [...byCurrencyMap.entries()].map(([currency, v]) => ({
        currency,
        amountExVat: roundMoney(v.amountExVat),
        toSendAmount: roundMoney(v.toSendAmount),
        sentAmount: roundMoney(v.sentAmount),
        hours: Math.round(v.hours * 100) / 100,
      })),
    };
  }, [filteredCustomers]);

  const prev = shiftMonth(view.year, view.month, -1);
  const next = shiftMonth(view.year, view.month, 1);

  useEffect(() => {
    if (!info) return;
    const t = window.setTimeout(() => setInfo(null), 4000);
    return () => window.clearTimeout(t);
  }, [info]);

  function run(
    action: () => Promise<
      | { ok: true; view: InvoiceMonthView }
      | { ok: false; error: string }
    >,
    options?: { clearInfo?: boolean }
  ) {
    setError(null);
    if (options?.clearInfo !== false) setInfo(null);
    startTransition(() => {
      void (async () => {
        const result = await action();
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setView(result.view);
      })();
    });
  }

  function runSuggest() {
    setError(null);
    setInfo(null);
    startTransition(() => {
      void (async () => {
        const result = await suggestInvoiceUnderlagAction(
          view.year,
          view.month
        );
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setView(result.view);
        const customersTouched = result.createdInvoices;
        if (result.addedLines === 0 && customersTouched === 0) {
          setInfo("No new lines to add — suggestions already applied.");
        } else {
          setInfo(
            `Added ${result.addedLines} line${result.addedLines === 1 ? "" : "s"}` +
              (customersTouched > 0
                ? ` · ${customersTouched} new customer${customersTouched === 1 ? "" : "s"}`
                : "")
          );
        }
      })();
    });
  }

  function addCustomer(match: CustomerOption, close?: () => void) {
    run(async () => {
      const result = await addCustomerToMonthAction(
        match.id,
        view.year,
        view.month
      );
      if (result.ok) {
        setAddCustomerQuery("");
        close?.();
      }
      return result;
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <PageHeader
        title="Invoice"
        description="Monthly billing worksheet — time, support agreements, and manual lines."
        className="mb-0 shrink-0"
      />

      <div className="mb-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="flex items-center gap-0.5">
          <Link
            href={monthHref(prev.year, prev.month)}
            className={quietNavClass}
            aria-label="Previous month"
            title="Previous month"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Link>
          <span className="min-w-[7.5rem] px-1 text-center text-[13px] capitalize text-text-primary">
            {view.monthLabel} {view.year}
          </span>
          <Link
            href={monthHref(next.year, next.month)}
            className={quietNavClass}
            aria-label="Next month"
            title="Next month"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
          <InvoiceFilterChips {...filterProps} />
          <InvoiceViewControls {...filterProps} />

          <button
            type="button"
            className={`${quietActionClass} relative`}
            disabled={pending}
            title={
              newTimeSummary.customers > 0
                ? `${newTimeSummary.customers} customer${
                    newTimeSummary.customers === 1 ? "" : "s"
                  } have +${formatHours(newTimeSummary.hours)} h not on lines — edit hours manually`
                : "Suggest from time & support"
            }
            onClick={runSuggest}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            <span>Suggest</span>
            {newTimeSummary.customers > 0 ? (
              <span
                className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500"
                aria-hidden
              />
            ) : null}
          </button>

          {missingCustomers.length > 0 ? (
            <ActionPopover
              title="Add customer"
              description="Add a customer without suggested lines."
              trigger={
                <>
                  <UserPlus className="h-3.5 w-3.5" aria-hidden />
                  <span>Customer</span>
                </>
              }
              triggerAriaLabel="Add customer"
              width={280}
            >
              {({ close }) => (
                <div className="flex flex-col gap-2">
                  <input
                    type="search"
                    autoFocus
                    value={addCustomerQuery}
                    onChange={(e) => setAddCustomerQuery(e.target.value)}
                    placeholder="Search customer…"
                    className="h-8 w-full rounded-md border border-border-form bg-bg-default px-2.5 text-[13px] outline-none focus:border-border-default focus:ring-1 focus:ring-border-default"
                  />
                  <ul className="max-h-48 overflow-y-auto">
                    {addCustomerMatches.length === 0 ? (
                      <li className="px-1 py-2 text-[12px] text-text-tertiary">
                        No matching customers
                      </li>
                    ) : (
                      addCustomerMatches.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            className="flex w-full rounded-md px-2 py-1.5 text-left text-[13px] text-text-primary hover:bg-bg-muted"
                            disabled={pending}
                            onClick={() => addCustomer(c, close)}
                          >
                            {c.name}
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              )}
            </ActionPopover>
          ) : null}
        </div>
      </div>

      {error ? (
        <p className="rounded-md border border-status-danger/30 bg-status-danger-subtle px-3 py-1.5 text-sm text-status-danger">
          {error}
        </p>
      ) : null}
      {info ? (
        <p className="rounded-md border border-border-subtle bg-bg-muted/60 px-3 py-1.5 text-sm text-text-secondary">
          {info}
        </p>
      ) : null}

      <div className="grid min-h-0 flex-1 gap-6 xl:grid-cols-[minmax(0,1fr)_13rem]">
        <div className="min-h-0 overflow-auto rounded-lg border border-border-subtle bg-bg-default">
          <table className="w-full min-w-[64rem] table-fixed border-collapse text-left text-[12px]">
            <thead className="sticky top-0 z-20 bg-table-header text-text-secondary shadow-[0_1px_0_var(--color-border-subtle)]">
              <tr>
                <th
                  className="w-9 px-1.5 py-1.5 pl-3 text-center font-medium"
                  title="Sent — entered in Fortnox"
                >
                  <Mail
                    className="mx-auto h-3.5 w-3.5 text-text-tertiary"
                    aria-hidden
                  />
                  <span className="sr-only">Sent</span>
                </th>
                <th
                  className="w-9 px-1.5 py-1.5 text-center font-medium"
                  title="To send — will be billed this month"
                >
                  <Clock
                    className="mx-auto h-3.5 w-3.5 text-text-tertiary"
                    aria-hidden
                  />
                  <span className="sr-only">To send</span>
                </th>
                <th className="sticky left-0 z-30 w-[26rem] max-w-[26rem] bg-table-header px-2 py-1.5 font-medium">
                  Customer
                </th>
                <th className="px-1.5 py-1.5 font-medium">Invoice line</th>
                <th className="w-20 px-1.5 py-1.5 text-right font-medium">
                  Hours
                </th>
                <th className="w-24 px-1.5 py-1.5 text-right font-medium">
                  Rate
                </th>
                <th className="w-28 px-1.5 py-1.5 text-right font-medium">
                  Sum ex VAT
                </th>
                <th className="w-8 px-1 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {view.customers.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-10 text-center text-text-tertiary"
                  >
                    <p className="text-[13px] text-text-secondary">
                      No invoices this month yet
                    </p>
                    <div className="mt-3 flex items-center justify-center gap-3">
                      <button
                        type="button"
                        className={quietActionClass}
                        disabled={pending}
                        onClick={runSuggest}
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden />
                        Suggest lines
                      </button>
                      {missingCustomers.length > 0 ? (
                        <span className="text-[12px] text-text-tertiary">
                          or add a customer above
                        </span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ) : null}
              {view.customers.length > 0 && filteredCustomers.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-8 text-center text-[13px] text-text-tertiary"
                  >
                    No customers match the current filter.
                  </td>
                </tr>
              ) : null}
              {filteredCustomers.map((block) => {
                const sumHours = block.lines.reduce(
                  (s, l) => s + (l.hours ?? 0),
                  0
                );
                const sumAmount = block.lines.reduce((s, l) => s + l.amount, 0);
                return (
                  <CustomerRows
                    key={block.invoiceId}
                    block={block}
                    sumHours={sumHours}
                    sumAmount={sumAmount}
                    pending={pending}
                    roles={rolesByCustomer.get(block.customerId) ?? []}
                    onShouldSend={(value) =>
                      run(() =>
                        setInvoiceShouldSendAction(
                          block.invoiceId,
                          value,
                          view.year,
                          view.month
                        )
                      )
                    }
                    onSent={(value) =>
                      run(() =>
                        setInvoiceSentAction(
                          block.invoiceId,
                          value,
                          view.year,
                          view.month
                        )
                      )
                    }
                    onNote={(note) =>
                      run(() =>
                        saveInvoiceInternalNoteAction(
                          block.invoiceId,
                          note,
                          view.year,
                          view.month
                        )
                      )
                    }
                    onTitle={(title) =>
                      run(() =>
                        saveInvoiceTitleAction(
                          block.invoiceId,
                          title,
                          view.year,
                          view.month
                        )
                      )
                    }
                    onAddInvoice={() =>
                      run(() =>
                        addInvoiceForCustomerAction(
                          block.customerId,
                          view.year,
                          view.month
                        )
                      )
                    }
                    onCopyToNextMonth={() => {
                      setError(null);
                      setInfo(null);
                      startTransition(() => {
                        void (async () => {
                          const result = await copyInvoiceToNextMonthAction(
                            block.invoiceId,
                            view.year,
                            view.month
                          );
                          if (!result.ok) {
                            setError(result.error);
                            return;
                          }
                          setView(result.view);
                          const label = invoiceMonthLabelSv(result.month);
                          setInfo(
                            <>
                              Copied to {label} {result.year}
                              {result.linesCopied > 0
                                ? ` · ${result.linesCopied} line${
                                    result.linesCopied === 1 ? "" : "s"
                                  }`
                                : ""}
                              {" · "}
                              <Link
                                href={monthHref(result.year, result.month)}
                                className="font-medium text-text-primary underline-offset-2 hover:underline"
                              >
                                Open {label}
                              </Link>
                            </>
                          );
                        })();
                      });
                    }}
                    onRemoveInvoice={() =>
                      run(() =>
                        removeInvoiceAction(
                          block.invoiceId,
                          view.year,
                          view.month
                        )
                      )
                    }
                    onAddLine={(preset) =>
                      run(() =>
                        addManualInvoiceLineAction(
                          block.invoiceId,
                          view.year,
                          view.month,
                          preset
                        )
                      )
                    }
                    onSaveLine={(lineId, patch) =>
                      run(() =>
                        saveInvoiceLineAction(
                          { lineId, ...patch },
                          view.year,
                          view.month
                        )
                      )
                    }
                    onRemoveLine={(lineId) =>
                      run(() =>
                        removeInvoiceLineAction(lineId, view.year, view.month)
                      )
                    }
                  />
                );
              })}
            </tbody>
          </table>
        </div>

        <aside className="flex h-fit w-[13.5rem] shrink-0 flex-col border-l border-border-subtle pl-4 xl:sticky xl:top-2">
          <div className="pb-3">
            <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-text-tertiary">
              {view.monthLabel}
            </p>
            {filteredCustomers.length !== view.customers.length ? (
              <p className="mt-1 text-[11px] text-text-tertiary">
                {filteredCustomers.length} of {view.customers.length} shown
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-text-tertiary">
                {view.customers.length} customer
                {view.customers.length === 1 ? "" : "s"}
              </p>
            )}
          </div>

          <div className="border-t border-border-subtle py-3">
            <p className="text-[10px] font-medium uppercase tracking-[0.06em] text-text-tertiary">
              Total ex VAT
            </p>
            {filteredTotals.byCurrency.length <= 1 ? (
              <p className="mt-1 text-[17px] font-semibold leading-tight tabular-nums tracking-tight text-text-primary">
                {formatMoney(
                  filteredTotals.amountExVat,
                  filteredTotals.byCurrency[0]?.currency ?? "SEK"
                )}
              </p>
            ) : (
              <ul className="mt-1 space-y-0.5">
                {filteredTotals.byCurrency.map((c) => (
                  <li
                    key={c.currency}
                    className="text-[14px] font-semibold tabular-nums text-text-primary"
                  >
                    {formatMoney(c.amountExVat, c.currency)}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex items-baseline justify-between gap-2 text-[12px]">
              <span className="text-text-tertiary">Support</span>
              <span className="tabular-nums text-text-secondary">
                {formatMoney(
                  filteredTotals.supportAmount,
                  filteredTotals.byCurrency[0]?.currency ?? "SEK"
                )}
                {filteredTotals.byCurrency.length > 1 ? "*" : ""}
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[12px]">
              <span className="text-text-tertiary">Hours</span>
              <span className="tabular-nums text-text-secondary">
                {formatHours(filteredTotals.hours)}
              </span>
            </div>
          </div>

          <div className="border-t border-border-subtle py-3">
            <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.06em] text-text-tertiary">
              Status
            </p>
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 pt-0.5 text-[12px] text-text-secondary">
                  <Clock
                    className="h-3 w-3 shrink-0 text-text-tertiary"
                    aria-hidden
                  />
                  To send
                </span>
                {filteredTotals.byCurrency.length <= 1 ? (
                  <span className="text-right text-[13px] font-medium tabular-nums text-text-primary">
                    {formatMoney(
                      filteredTotals.toSendAmount,
                      filteredTotals.byCurrency[0]?.currency ?? "SEK"
                    )}
                  </span>
                ) : (
                  <ul className="space-y-0.5 text-right">
                    {filteredTotals.byCurrency.map((c) => (
                      <li
                        key={`tosend-${c.currency}`}
                        className="text-[12px] font-medium tabular-nums text-text-primary"
                      >
                        {formatMoney(c.toSendAmount, c.currency)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 pt-0.5 text-[12px] text-text-secondary">
                  <Mail
                    className="h-3 w-3 shrink-0 text-text-tertiary"
                    aria-hidden
                  />
                  Sent
                </span>
                {filteredTotals.byCurrency.length <= 1 ? (
                  <span className="text-right text-[13px] font-medium tabular-nums text-text-primary">
                    {formatMoney(
                      filteredTotals.sentAmount,
                      filteredTotals.byCurrency[0]?.currency ?? "SEK"
                    )}
                  </span>
                ) : (
                  <ul className="space-y-0.5 text-right">
                    {filteredTotals.byCurrency.map((c) => (
                      <li
                        key={`sent-${c.currency}`}
                        className="text-[12px] font-medium tabular-nums text-text-primary"
                      >
                        {formatMoney(c.sentAmount, c.currency)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-border-subtle pt-3 text-[10px] leading-relaxed text-text-tertiary">
            <p>Sent = entered in Fortnox. To send = bill this month.</p>
            <p className="mt-1">Notes apply to this billing month only.</p>
            {filteredTotals.byCurrency.length > 1 ? (
              <p className="mt-1">* Support summed across currencies.</p>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

function CustomerRows({
  block,
  sumHours,
  sumAmount,
  pending,
  roles,
  onShouldSend,
  onSent,
  onNote,
  onTitle,
  onAddInvoice,
  onCopyToNextMonth,
  onRemoveInvoice,
  onAddLine,
  onSaveLine,
  onRemoveLine,
}: {
  block: InvoiceMonthView["customers"][number];
  sumHours: number;
  sumAmount: number;
  pending: boolean;
  roles: CustomerRoleOption[];
  onShouldSend: (value: boolean) => void;
  onSent: (value: boolean) => void;
  onNote: (note: string) => void;
  onTitle: (title: string) => void;
  onAddInvoice: () => void;
  onCopyToNextMonth: () => void;
  onRemoveInvoice: () => void;
  onAddLine: (preset?: {
    description?: string;
    hours?: number | null;
    rate?: number | null;
  }) => void;
  onSaveLine: (
    lineId: string,
    patch: {
      description?: string;
      hours?: number | null;
      rate?: number | null;
      amount?: number;
    }
  ) => void;
  onRemoveLine: (lineId: string) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const lines = block.lines;
  const lineCount = lines.length;
  const deleteMessage = block.sent
    ? `Delete invoice for ${block.customerName}? It is marked as sent${
        lineCount > 0
          ? ` and has ${lineCount} line${lineCount === 1 ? "" : "s"}`
          : ""
      }. This cannot be undone.`
    : `Delete invoice for ${block.customerName}${
        lineCount > 0
          ? ` (${lineCount} line${lineCount === 1 ? "" : "s"})`
          : ""
      }? This cannot be undone.`;
  // First content row (line or empty) + total
  const rowSpan = Math.max(lines.length, 1) + 1;
  const displayLines =
    lines.length > 0
      ? lines
      : [
          {
            id: `empty-${block.invoiceId}`,
            invoiceId: block.invoiceId,
            sortOrder: 0,
            lineType: "manual" as const,
            description: "",
            hours: null as number | null,
            rate: null as number | null,
            amount: 0,
            sourceKey: null as string | null,
          },
        ];
  const isEmpty = lines.length === 0;

  return (
    <>
      {displayLines.map((line, index) => (
        <tr
          key={line.id}
          className={`group/row align-middle hover:bg-bg-muted/25 ${
            index === 0 ? "border-t-2 border-border-default" : ""
          }`}
        >
          {index === 0 ? (
            <>
              <td
                className="bg-bg-default px-1.5 py-1 pl-3 text-center align-top"
                rowSpan={rowSpan}
              >
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-[var(--color-accent-primary)]"
                  checked={block.sent}
                  disabled={pending}
                  onChange={(e) => onSent(e.target.checked)}
                  aria-label={`Sent ${block.customerName}`}
                  title="Sent"
                />
              </td>
              <td
                className="bg-bg-default px-1.5 py-1 text-center align-top"
                rowSpan={rowSpan}
              >
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-[var(--color-accent-primary)]"
                  checked={block.shouldSend}
                  disabled={pending}
                  onChange={(e) => onShouldSend(e.target.checked)}
                  aria-label={`To send ${block.customerName}`}
                  title="To send"
                />
              </td>
              <td
                className="sticky left-0 z-10 w-[26rem] max-w-[26rem] overflow-hidden bg-bg-default px-2.5 py-1.5 align-top"
                rowSpan={rowSpan}
              >
                <div className="flex w-full items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 overflow-hidden pr-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <div
                        className="truncate text-[13px] font-semibold leading-tight text-text-primary"
                        title={block.customerName}
                      >
                        {block.customerName}
                      </div>
                      {block.invoiceNumber === 1 &&
                      block.newTimeHours != null &&
                      block.newTimeHours > 0 ? (
                        <span
                          className="inline-flex shrink-0 items-center gap-0.5 text-amber-600/90"
                          title={
                            block.sent
                              ? `+${formatHours(block.newTimeHours)} h in time reports not on lines (invoice marked sent)`
                              : `+${formatHours(block.newTimeHours)} h in time reports not on lines — adjust hours manually`
                          }
                          aria-label={`New time +${formatHours(block.newTimeHours)} hours`}
                        >
                          <Clock className="h-3 w-3" aria-hidden />
                          <span className="text-[10px] tabular-nums font-medium">
                            +{formatHours(block.newTimeHours)}h
                          </span>
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-normal text-text-tertiary">
                      <span className="tracking-wide">{block.currency}</span>
                      {block.invoiceCount > 1 ? (
                        <span className="tabular-nums">
                          · Invoice {block.invoiceNumber}
                        </span>
                      ) : null}
                    </div>
                    {block.invoiceCount > 1 || block.title.trim() ? (
                      <input
                        className="mt-0.5 h-5 w-full min-w-0 rounded border border-transparent bg-transparent px-0 text-[11px] text-text-secondary placeholder:text-text-tertiary hover:border-border-form focus:border-border-form focus:outline-none"
                        defaultValue={block.title}
                        placeholder="Invoice label…"
                        disabled={pending}
                        onBlur={(e) => {
                          if (e.target.value !== block.title) {
                            onTitle(e.target.value);
                          }
                        }}
                      />
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <InvoiceNoteButton
                      customerName={block.customerName}
                      note={block.note}
                      previousMonthNote={block.previousMonthNote}
                      pending={pending}
                      onSave={onNote}
                    />
                    <AddLineControl
                      pending={pending}
                      roles={roles}
                      currency={block.currency}
                      onAddLine={onAddLine}
                    />
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-text-tertiary hover:bg-bg-muted hover:text-text-primary disabled:opacity-50"
                      disabled={pending}
                      title="Copy to next month"
                      aria-label="Copy invoice to next month"
                      onClick={onCopyToNextMonth}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-text-tertiary hover:bg-bg-muted hover:text-text-primary disabled:opacity-50"
                      disabled={pending}
                      title="Add another invoice for this customer"
                      aria-label="Add another invoice for this customer"
                      onClick={onAddInvoice}
                    >
                      <CopyPlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-text-tertiary hover:bg-bg-muted hover:text-status-danger disabled:opacity-50"
                      disabled={pending}
                      title="Delete invoice"
                      aria-label={`Delete invoice for ${block.customerName}`}
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <ConfirmModal
                  isOpen={confirmDelete}
                  title="Delete invoice"
                  message={deleteMessage}
                  confirmLabel="Delete"
                  variant="danger"
                  onClose={() => setConfirmDelete(false)}
                  onConfirm={onRemoveInvoice}
                />
              </td>
            </>
          ) : null}

          <td
            className={`px-1.5 py-0.5 ${
              index > 0 ? "border-t border-border-subtle/40" : ""
            }`}
          >
            {isEmpty ? (
              <span className="px-1 text-[12px] text-text-tertiary">
                No lines yet
              </span>
            ) : (
              <input
                className={cellInputClass}
                defaultValue={line.description}
                placeholder="Description…"
                disabled={pending}
                onBlur={(e) => {
                  const next = e.target.value;
                  if (next !== line.description) {
                    onSaveLine(line.id, { description: next });
                  }
                }}
              />
            )}
          </td>
          <td
            className={`px-1.5 py-0.5 text-right ${
              index > 0 ? "border-t border-border-subtle/40" : ""
            }`}
          >
            {!isEmpty && line.lineType !== "support" ? (
              <input
                className={`${cellInputClass} text-right tabular-nums`}
                defaultValue={line.hours ?? ""}
                disabled={pending}
                onBlur={(e) => {
                  const raw = e.target.value.trim();
                  const hours =
                    raw === "" ? null : Number(raw.replace(",", "."));
                  if (Number.isNaN(hours as number)) return;
                  if (hours !== line.hours) onSaveLine(line.id, { hours });
                }}
              />
            ) : null}
          </td>
          <td
            className={`px-1.5 py-0.5 text-right ${
              index > 0 ? "border-t border-border-subtle/40" : ""
            }`}
          >
            {!isEmpty && line.lineType !== "support" ? (
              <input
                className={`${cellInputClass} text-right tabular-nums`}
                defaultValue={line.rate ?? ""}
                disabled={pending}
                onBlur={(e) => {
                  const raw = e.target.value.trim();
                  const rate =
                    raw === "" ? null : Number(raw.replace(",", "."));
                  if (Number.isNaN(rate as number)) return;
                  if (rate !== line.rate) onSaveLine(line.id, { rate });
                }}
              />
            ) : null}
          </td>
          <td
            className={`px-1.5 py-0.5 text-right tabular-nums text-text-primary ${
              index > 0 ? "border-t border-border-subtle/40" : ""
            }`}
          >
            {!isEmpty ? (
              line.lineType === "support" ? (
                <input
                  className={`${cellInputClass} text-right tabular-nums`}
                  defaultValue={line.amount}
                  disabled={pending}
                  onBlur={(e) => {
                    const amount = Number(
                      e.target.value.trim().replace(",", ".")
                    );
                    if (Number.isNaN(amount)) return;
                    if (amount !== line.amount) onSaveLine(line.id, { amount });
                  }}
                />
              ) : (
                <span className="px-1">
                  {formatMoney(
                    computeLineAmount({
                      lineType: line.lineType,
                      hours: line.hours,
                      rate: line.rate,
                      amount: line.amount,
                    }),
                    block.currency
                  )}
                </span>
              )
            ) : null}
          </td>

          <td
            className={`px-0.5 py-0.5 ${
              index > 0 ? "border-t border-border-subtle/40" : ""
            }`}
          >
            {!isEmpty ? (
              <button
                type="button"
                className="rounded p-0.5 text-text-tertiary opacity-0 hover:bg-bg-muted hover:text-text-primary group-hover/row:opacity-100"
                disabled={pending}
                aria-label="Remove line"
                onClick={() => onRemoveLine(line.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </td>
        </tr>
      ))}

      <tr className="border-t border-border-default bg-bg-muted/50">
        <td className="px-1.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
          Total
        </td>
        <td className="px-1.5 py-1.5 text-right text-[12px] font-semibold tabular-nums text-text-primary">
          {formatHours(sumHours)}
        </td>
        <td className="px-1.5 py-1.5" />
        <td className="px-1.5 py-1.5 text-right text-[12px] font-semibold tabular-nums text-text-primary">
          {formatMoney(roundMoney(sumAmount), block.currency)}
        </td>
        <td className="px-0.5 py-1.5" />
      </tr>
    </>
  );
}

function InvoiceNoteButton({
  customerName,
  note,
  previousMonthNote,
  pending,
  onSave,
}: {
  customerName: string;
  note: string;
  previousMonthNote: string;
  pending: boolean;
  onSave: (note: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(note);
  const hasNote = note.trim().length > 0;
  const hasPrevious = previousMonthNote.trim().length > 0;

  const titleParts: string[] = [];
  if (hasNote) titleParts.push("Has note");
  if (hasPrevious) titleParts.push("Previous month note");
  if (titleParts.length === 0) titleParts.push("Add note");

  return (
    <>
      <button
        type="button"
        className={`relative inline-flex h-7 w-7 items-center justify-center rounded-sm transition-colors hover:bg-bg-muted disabled:opacity-50 ${
          hasNote
            ? "text-accent-primary-text"
            : hasPrevious
              ? "text-text-secondary"
              : "text-text-tertiary hover:text-text-primary"
        }`}
        disabled={pending}
        title={titleParts.join(" · ")}
        aria-label={`Note for ${customerName}`}
        onClick={() => {
          setDraft(note);
          setOpen(true);
        }}
      >
        <StickyNote
          className={`h-3.5 w-3.5 ${hasNote ? "fill-accent-primary-subtle" : ""}`}
          aria-hidden
        />
        {hasPrevious ? (
          <span
            className={`absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full ${
              hasNote ? "bg-text-secondary" : "bg-status-warning"
            }`}
            aria-hidden
          />
        ) : null}
      </button>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Internal note"
        subtitle={customerName}
        contentClassName="max-w-sm p-4"
        titleClassName="pr-8 text-[14px] font-semibold text-text-primary"
        subtitleClassName="pr-8 text-[12px] text-text-tertiary"
        overlayClassName="fixed inset-0 z-50 bg-black/10"
      >
        <div className="mt-3 flex flex-col gap-3">
          {hasPrevious ? (
            <div className="rounded-md border border-border-subtle bg-bg-muted/40 px-2.5 py-2">
              <p className="text-[11px] font-medium text-text-tertiary">
                Previous month
              </p>
              <p className="mt-1 whitespace-pre-wrap text-[12px] leading-snug text-text-secondary">
                {previousMonthNote}
              </p>
              <button
                type="button"
                className="mt-2 text-[11px] text-text-link hover:underline"
                disabled={pending}
                onClick={() => {
                  setDraft((d) =>
                    d.trim()
                      ? `${d.trim()}\n\n${previousMonthNote.trim()}`
                      : previousMonthNote.trim()
                  );
                }}
              >
                Copy into this month
              </button>
            </div>
          ) : null}
          <textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={pending}
            rows={5}
            placeholder="Note for this billing month…"
            className="w-full resize-y rounded-md border border-border-form bg-bg-default px-2.5 py-2 text-[13px] leading-snug text-text-primary outline-none focus:border-border-default focus:ring-1 focus:ring-border-default"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() => {
                if (draft !== note) onSave(draft);
                setOpen(false);
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

function AddLineControl({
  pending,
  roles,
  currency,
  onAddLine,
}: {
  pending: boolean;
  roles: CustomerRoleOption[];
  currency: string;
  onAddLine: (preset?: {
    description?: string;
    hours?: number | null;
    rate?: number | null;
  }) => void;
}) {
  const iconButtonClass =
    "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-text-tertiary transition-colors hover:bg-bg-muted hover:text-text-primary disabled:opacity-50";

  if (roles.length === 0) {
    return (
      <button
        type="button"
        className={iconButtonClass}
        disabled={pending}
        aria-label="Add line"
        title="Add line"
        onClick={() => onAddLine({ description: "" })}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    );
  }

  return (
    <ActionPopover
      title="Add line"
      description="Pick a Time report role, or add a blank line."
      trigger={<Plus className="h-3.5 w-3.5" />}
      triggerAriaLabel="Add line"
      width={280}
      className="inline-flex shrink-0 [&_button]:h-7 [&_button]:w-7 [&_button]:justify-center [&_button]:gap-0 [&_button]:rounded-sm [&_button]:px-0 [&_button]:text-text-tertiary [&_button:hover]:bg-bg-muted [&_button:hover]:text-text-primary"
    >
      {({ close }) => (
        <div className="flex flex-col gap-0.5">
          <ul className="max-h-56 overflow-y-auto">
            {roles.map((role) => (
              <li key={role.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-text-primary hover:bg-bg-muted disabled:opacity-50"
                  disabled={pending}
                  onClick={() => {
                    onAddLine({
                      description: role.name,
                      hours: 0,
                      rate: role.rate,
                    });
                    close();
                  }}
                >
                  <span className="min-w-0 truncate">{role.name}</span>
                  <span className="shrink-0 tabular-nums text-[11px] text-text-tertiary">
                    {role.rate.toLocaleString("sv-SE")}{" "}
                    {role.currency || currency}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="mt-1 border-t border-border-subtle px-2 py-1.5 text-left text-[13px] text-text-secondary hover:bg-bg-muted hover:text-text-primary disabled:opacity-50"
            disabled={pending}
            onClick={() => {
              onAddLine({ description: "" });
              close();
            }}
          >
            Blank line
          </button>
        </div>
      )}
    </ActionPopover>
  );
}
