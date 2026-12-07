"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ListFilter } from "lucide-react";
import { RemovableFilterChip } from "@/components/ui";
import { toggleIdInList } from "@/lib/idListFilter";

type Menu = { top: number; left: number };

const MENU_WIDTH = 240;

function menuLeft(rect: DOMRect) {
  return Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8);
}

function triggerClass(active: boolean) {
  return `inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] transition-colors ${
    active
      ? "bg-accent-primary-subtle text-accent-primary-text"
      : "text-text-secondary hover:bg-bg-muted hover:text-text-primary"
  }`;
}

type NamedOption = { id: string; name: string };

export type InvoiceStatusFilter = "toSend" | "sent";

type FilterProps = {
  customers: NamedOption[];
  accountManagers: NamedOption[];
  customerFilterIds: string[];
  onCustomerFilterChange: (ids: string[]) => void;
  accountManagerFilterIds: string[];
  onAccountManagerFilterChange: (ids: string[]) => void;
  statusFilters: InvoiceStatusFilter[];
  onStatusFiltersChange: (values: InvoiceStatusFilter[]) => void;
};

export function InvoiceFilterChips({
  customers,
  accountManagers,
  customerFilterIds,
  onCustomerFilterChange,
  accountManagerFilterIds,
  onAccountManagerFilterChange,
  statusFilters,
  onStatusFiltersChange,
}: FilterProps) {
  const customerChips = customerFilterIds
    .map((id) => {
      const customer = customers.find((c) => c.id === id);
      if (!customer) return null;
      return (
        <RemovableFilterChip
          key={`customer-${id}`}
          prefix="Customer"
          label={customer.name}
          onRemove={() =>
            onCustomerFilterChange(customerFilterIds.filter((x) => x !== id))
          }
        />
      );
    })
    .filter(Boolean);

  const amChips = accountManagerFilterIds
    .map((id) => {
      const am = accountManagers.find((a) => a.id === id);
      if (!am) return null;
      return (
        <RemovableFilterChip
          key={`am-${id}`}
          prefix="AM"
          label={am.name}
          onRemove={() =>
            onAccountManagerFilterChange(
              accountManagerFilterIds.filter((x) => x !== id)
            )
          }
        />
      );
    })
    .filter(Boolean);

  const statusChips = statusFilters.map((status) => (
    <RemovableFilterChip
      key={`status-${status}`}
      label={status === "toSend" ? "To send" : "Sent"}
      onRemove={() =>
        onStatusFiltersChange(statusFilters.filter((s) => s !== status))
      }
    />
  ));

  const chips = [...customerChips, ...amChips, ...statusChips];
  if (chips.length === 0) return null;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">{chips}</div>
  );
}

export function InvoiceViewControls({
  customers,
  accountManagers,
  customerFilterIds,
  onCustomerFilterChange,
  accountManagerFilterIds,
  onAccountManagerFilterChange,
  statusFilters,
  onStatusFiltersChange,
}: FilterProps) {
  const [menu, setMenu] = useState<Menu | null>(null);

  const filterActive =
    customerFilterIds.length > 0 ||
    accountManagerFilterIds.length > 0 ||
    statusFilters.length > 0;

  useEffect(() => {
    if (!menu) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-invoice-view-menu]")) return;
      setMenu(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenu(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menu]);

  return (
    <>
      <button
        type="button"
        data-invoice-view-menu
        aria-label="Filter invoices"
        aria-expanded={menu != null}
        aria-haspopup="menu"
        className={triggerClass(filterActive)}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({
            top: rect.bottom + 4,
            left: menuLeft(rect),
          });
        }}
      >
        <ListFilter className="h-3.5 w-3.5" aria-hidden />
        <span>Filter</span>
      </button>

      {menu
        ? createPortal(
            <div
              data-invoice-view-menu
              role="menu"
              className="fixed z-50 max-h-[min(70vh,28rem)] min-w-56 overflow-y-auto rounded-lg border border-border-subtle bg-bg-default py-1 shadow-lg"
              style={{ top: menu.top, left: menu.left, width: MENU_WIDTH }}
            >
              <p className="px-3 py-1.5 text-label-s text-text-tertiary">
                Status
              </p>
              <MenuRow
                selected={statusFilters.includes("sent")}
                onSelect={() =>
                  onStatusFiltersChange(toggleStatus(statusFilters, "sent"))
                }
              >
                Sent
              </MenuRow>
              <MenuRow
                selected={statusFilters.includes("toSend")}
                onSelect={() =>
                  onStatusFiltersChange(toggleStatus(statusFilters, "toSend"))
                }
              >
                To send
              </MenuRow>

              {accountManagers.length > 0 ? (
                <>
                  <p className="mt-1 border-t border-border-subtle px-3 py-1.5 text-label-s text-text-tertiary">
                    Account manager
                  </p>
                  <MenuRow
                    selected={accountManagerFilterIds.length === 0}
                    onSelect={() => onAccountManagerFilterChange([])}
                  >
                    All AMs
                  </MenuRow>
                  {accountManagers.map((am) => (
                    <MenuRow
                      key={am.id}
                      selected={accountManagerFilterIds.includes(am.id)}
                      onSelect={() =>
                        onAccountManagerFilterChange(
                          toggleIdInList(accountManagerFilterIds, am.id)
                        )
                      }
                    >
                      <span className="min-w-0 truncate">{am.name}</span>
                    </MenuRow>
                  ))}
                </>
              ) : null}

              {customers.length > 0 ? (
                <>
                  <p className="mt-1 border-t border-border-subtle px-3 py-1.5 text-label-s text-text-tertiary">
                    Customer
                  </p>
                  <MenuRow
                    selected={customerFilterIds.length === 0}
                    onSelect={() => onCustomerFilterChange([])}
                  >
                    All customers
                  </MenuRow>
                  {customers.map((customer) => (
                    <MenuRow
                      key={customer.id}
                      selected={customerFilterIds.includes(customer.id)}
                      onSelect={() =>
                        onCustomerFilterChange(
                          toggleIdInList(customerFilterIds, customer.id)
                        )
                      }
                    >
                      <span className="min-w-0 truncate">{customer.name}</span>
                    </MenuRow>
                  ))}
                </>
              ) : null}

              {filterActive ? (
                <button
                  type="button"
                  className="mt-1 flex w-full border-t border-border-subtle px-3 py-1.5 text-left text-body-m text-text-secondary hover:bg-bg-muted hover:text-text-primary"
                  onClick={() => {
                    onCustomerFilterChange([]);
                    onAccountManagerFilterChange([]);
                    onStatusFiltersChange([]);
                    setMenu(null);
                  }}
                >
                  Clear filter
                </button>
              ) : null}
            </div>,
            document.body
          )
        : null}
    </>
  );
}

function toggleStatus(
  current: InvoiceStatusFilter[],
  value: InvoiceStatusFilter
): InvoiceStatusFilter[] {
  return current.includes(value)
    ? current.filter((s) => s !== value)
    : [...current, value];
}

function MenuRow({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={selected}
      className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-body-m text-text-primary hover:bg-bg-muted"
      onClick={onSelect}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <Check
        className={`h-3.5 w-3.5 shrink-0 ${
          selected ? "text-text-primary" : "text-transparent"
        }`}
        aria-hidden
      />
    </button>
  );
}
