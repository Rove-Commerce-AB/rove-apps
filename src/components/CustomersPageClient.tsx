"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MessageCircle, Plus } from "lucide-react";
import { AddCustomerModal } from "@/components/AddCustomerModal";
import { CustomerDrawerContent } from "@/components/CustomerDrawerContent";
import { CustomerFavicon } from "@/components/CustomerFavicon";
import { ListFilterMenu } from "@/components/ListFilterMenu";
import {
  ListSearchInput,
  ListTableToolbar,
} from "@/components/ListTableToolbar";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  SideDrawer,
  type DataTableColumn,
} from "@/components/ui";
import type {
  CustomerConsultant,
  CustomerConsultantsByCustomerId,
} from "@/lib/customerConsultantsQueries";
import type {
  CustomerAppUser,
  CustomerAppUsersByCustomerId,
} from "@/lib/customerAppUsersQueries";
import { ROUTES, customerSettingsHref } from "@/lib/routes";
import { compareTextSv } from "@/lib/sort";
import type { CustomerWithDetails } from "@/types";

type SortKey =
  | "name"
  | "accountManager"
  | "subscriptionId"
  | "litiumVersion"
  | "activeProjects"
  | "support";
type SortDirection = "asc" | "desc";

function sortCustomers(
  list: CustomerWithDetails[],
  sortKey: SortKey,
  sortDirection: SortDirection
): CustomerWithDetails[] {
  const direction = sortDirection === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    switch (sortKey) {
      case "accountManager":
        return (
          direction *
            compareTextSv(
              a.accountManagerName ?? "",
              b.accountManagerName ?? ""
            ) || compareTextSv(a.name, b.name)
        );
      case "subscriptionId":
        return (
          direction *
            compareTextSv(a.subscriptionId ?? "", b.subscriptionId ?? "") ||
          compareTextSv(a.name, b.name)
        );
      case "litiumVersion":
        return (
          direction *
            compareTextSv(a.litiumVersion ?? "", b.litiumVersion ?? "") ||
          compareTextSv(a.name, b.name)
        );
      case "activeProjects":
        return (
          direction * (a.activeProjectCount - b.activeProjectCount) ||
          compareTextSv(a.name, b.name)
        );
      case "support":
        return (
          direction *
            (Number(a.hasActiveSupportContract) -
              Number(b.hasActiveSupportContract)) ||
          compareTextSv(a.name, b.name)
        );
      default:
        return direction * compareTextSv(a.name, b.name);
    }
  });
}

type Props = {
  customers: CustomerWithDetails[];
  consultantsByCustomer: CustomerConsultantsByCustomerId;
  usersByCustomer: CustomerAppUsersByCustomerId;
  allConsultants: { id: string; name: string }[];
  allCustomerUsers: CustomerAppUser[];
  error: string | null;
  isAdmin?: boolean;
};

function CustomerAvatar({
  customer,
  size = "sm",
}: {
  customer: CustomerWithDetails;
  size?: "sm" | "md";
}) {
  const sizeClass = size === "md" ? "h-10 w-10 text-sm" : "h-8 w-8 text-xs";

  if (customer.logoUrl) {
    return (
      <span
        className={`flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden rounded-full border border-border-subtle bg-bg-default`}
      >
        {/* Customer logos are user-provided remote URLs without a shared image loader. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={customer.logoUrl}
          alt=""
          className="h-full w-full object-contain p-1"
        />
      </span>
    );
  }

  return (
    <span
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-full font-semibold text-white`}
      style={{ backgroundColor: customer.color }}
      aria-hidden
    >
      {customer.initials}
    </span>
  );
}

export function CustomersPageClient({
  customers,
  consultantsByCustomer = {},
  usersByCustomer = {},
  allConsultants = [],
  allCustomerUsers = [],
  error,
  isAdmin = false,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const routeId = useMemo(() => {
    const prefix = `${ROUTES.customers}/`;
    if (!pathname.startsWith(prefix)) return null;
    const rest = pathname.slice(prefix.length);
    if (!rest || rest.includes("/")) return null;
    return rest;
  }, [pathname]);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [accountManagerFilterIds, setAccountManagerFilterIds] = useState<
    string[]
  >([]);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDirection, setSortDirection] =
    useState<SortDirection>("asc");
  const [showInactive, setShowInactive] = useState(false);

  const matchingCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return customers.filter((customer) => {
      if (
        accountManagerFilterIds.length > 0 &&
        (!customer.accountManagerId ||
          !accountManagerFilterIds.includes(customer.accountManagerId))
      ) {
        return false;
      }
      if (!query) return true;
      return (
        customer.name.toLowerCase().includes(query) ||
        (customer.accountManagerName ?? "").toLowerCase().includes(query) ||
        (customer.contactName ?? "").toLowerCase().includes(query) ||
        (customer.contactEmail ?? "").toLowerCase().includes(query) ||
        (customer.subscriptionId ?? "").toLowerCase().includes(query) ||
        (customer.litiumVersion ?? "").toLowerCase().includes(query)
      );
    });
  }, [accountManagerFilterIds, customers, search]);

  const activeCustomers = useMemo(
    () =>
      sortCustomers(
        matchingCustomers.filter((customer) => customer.isActive),
        sortKey,
        sortDirection
      ),
    [matchingCustomers, sortDirection, sortKey]
  );
  const inactiveCustomers = useMemo(
    () =>
      sortCustomers(
        matchingCustomers.filter((customer) => !customer.isActive),
        sortKey,
        sortDirection
      ),
    [matchingCustomers, sortDirection, sortKey]
  );
  const tableRows = showInactive
    ? [...activeCustomers, ...inactiveCustomers]
    : activeCustomers;

  const selectedCustomer =
    routeId == null
      ? null
      : customers.find((customer) => customer.id === routeId) ?? null;
  const assignedConsultants: CustomerConsultant[] =
    selectedCustomer == null
      ? []
      : consultantsByCustomer?.[selectedCustomer.id] ?? [];
  const assignedUsers: CustomerAppUser[] =
    selectedCustomer == null
      ? []
      : usersByCustomer?.[selectedCustomer.id] ?? [];

  const columns: DataTableColumn<CustomerWithDetails>[] = [
    {
      id: "name",
      header: "Name",
      sortable: true,
      width: "16rem",
      cell: (customer) => (
        <span className="flex min-w-0 items-center gap-2">
          <CustomerFavicon
            name={customer.name}
            url={customer.url}
            color={customer.color}
          />
          <span className="min-w-0 truncate">{customer.name}</span>
        </span>
      ),
    },
    {
      id: "accountManager",
      header: "Account manager",
      sortable: true,
      secondary: true,
      width: "12rem",
      cell: (customer) => customer.accountManagerName || null,
    },
    {
      id: "subscriptionId",
      header: "Subscription",
      sortable: true,
      secondary: true,
      width: "8rem",
      cell: (customer) =>
        customer.subscriptionId ? (
          <span className="tabular-nums">{customer.subscriptionId}</span>
        ) : null,
    },
    {
      id: "litiumVersion",
      header: "Litium",
      sortable: true,
      secondary: true,
      width: "7rem",
      cell: (customer) => customer.litiumVersion || null,
    },
    {
      id: "activeProjects",
      header: "Projects",
      sortable: true,
      align: "right",
      width: "5.5rem",
      cell: (customer) => (
        <span className="tabular-nums">{customer.activeProjectCount}</span>
      ),
    },
    {
      id: "support",
      header: "Support",
      sortable: true,
      align: "center",
      width: "5rem",
      cell: (customer) =>
        customer.hasActiveSupportContract ? (
          <span
            className="inline-flex text-text-tertiary"
            title="Active support contract"
            aria-label="Active support contract"
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />
          </span>
        ) : null,
    },
    {
      id: "spacer",
      header: "",
      cell: () => null,
    },
  ];

  function handleSort(columnId: string) {
    const key = columnId as SortKey;
    if (sortKey === key) {
      setSortDirection((direction) =>
        direction === "asc" ? "desc" : "asc"
      );
      return;
    }
    setSortKey(key);
    setSortDirection("asc");
  }

  const accountManagerOptions = useMemo(() => {
    const accountManagers = new Map<string, string>();
    for (const customer of customers) {
      if (!customer.isActive) continue;
      if (!customer.accountManagerId || !customer.accountManagerName) continue;
      accountManagers.set(
        customer.accountManagerId,
        customer.accountManagerName
      );
    }
    return [...accountManagers.entries()]
      .sort(([, a], [, b]) => compareTextSv(a, b))
      .map(([id, name]) => ({ id, name }));
  }, [customers]);

  function openCustomer(id: string) {
    router.push(customerSettingsHref(id), { scroll: false });
  }

  function closeDrawer() {
    router.push(ROUTES.customers, { scroll: false });
  }

  return (
    <>
      <AddCustomerModal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSuccess={() => router.refresh()}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-hidden">
        <div className="shrink-0">
          <PageHeader
            title="Customers"
            description="Manage customer organizations, projects and assignments."
          >
            <Button
              type="button"
              variant="primary"
              onClick={() => setAddModalOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden />
              Add customer
            </Button>
          </PageHeader>
        </div>

        {error ? (
          <p className="shrink-0 text-body-m text-danger" role="alert">
            Error: {error}
          </p>
        ) : null}

        {!error && customers.length === 0 ? (
          <EmptyState
            title="No customers yet"
            description="Add your first customer to start creating projects and managing rates."
            actionLabel="Add customer"
            onAction={() => setAddModalOpen(true)}
          />
        ) : null}

        {!error && customers.length > 0 ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <ListTableToolbar
              className="shrink-0"
              leading={
                <ListSearchInput
                  placeholder="Search customers…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label="Search customers"
                />
              }
              trailing={
                <ListFilterMenu
                  ariaLabel="Filter customers"
                  sections={[
                    {
                      id: "accountManager",
                      label: "Account manager",
                      allLabel: "All account managers",
                      options: accountManagerOptions,
                      selectedIds: accountManagerFilterIds,
                      onChange: setAccountManagerFilterIds,
                    },
                  ]}
                />
              }
            />

            {matchingCustomers.length === 0 ? (
              <p className="px-1 py-6 text-body-m text-text-secondary">
                No customers match this filter.
              </p>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className="min-h-0 flex-1 overflow-auto">
                  <DataTable
                    className="table-fixed"
                    density="compact"
                    columns={columns}
                    rows={tableRows}
                    getRowId={(customer) => customer.id}
                    onRowClick={(customer) => openCustomer(customer.id)}
                    selectedRowId={routeId ?? undefined}
                    getRowClassName={(customer) =>
                      customer.isActive ? undefined : "opacity-70"
                    }
                    sort={{
                      columnId: sortKey,
                      direction: sortDirection,
                      onSort: handleSort,
                    }}
                  />
                </div>
                {inactiveCustomers.length > 0 ? (
                  <div className="shrink-0 border-t border-border-subtle px-1 py-1.5">
                    <button
                      type="button"
                      onClick={() => setShowInactive((show) => !show)}
                      className="w-full rounded-md px-2 py-1.5 text-center text-[13px] text-text-tertiary transition-colors hover:bg-bg-muted/40 hover:text-text-secondary"
                      aria-label={
                        showInactive
                          ? "Hide inactive customers"
                          : "Show inactive customers"
                      }
                    >
                      {showInactive
                        ? "Hide inactive"
                        : `Show inactive (${inactiveCustomers.length})`}
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </div>

      <SideDrawer
        open={routeId != null}
        onOpenChange={(open) => {
          if (!open) closeDrawer();
        }}
        title={selectedCustomer?.name ?? "Customer"}
        header={
          selectedCustomer ? (
            <div className="flex items-start gap-3">
              <CustomerAvatar customer={selectedCustomer} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <p className="text-heading-l leading-tight text-text-primary">
                    {selectedCustomer.name}
                  </p>
                  <Badge
                    variant={
                      selectedCustomer.isActive ? "active" : "inactive"
                    }
                    className="px-2 py-0.5"
                  >
                    {selectedCustomer.isActive ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-text-tertiary">
                  {selectedCustomer.isInternal
                    ? "Internal customer"
                    : "Standard customer"}
                </p>
              </div>
            </div>
          ) : undefined
        }
        bodyClassName="flex min-h-0 flex-col overflow-hidden p-0"
      >
        {selectedCustomer ? (
          <CustomerDrawerContent
            key={selectedCustomer.id}
            customer={selectedCustomer}
            assignedConsultants={assignedConsultants}
            assignedUsers={assignedUsers}
            allConsultants={allConsultants}
            allCustomerUsers={allCustomerUsers}
            isAdmin={isAdmin}
          />
        ) : routeId != null ? (
          <p className="px-6 py-4 text-sm text-text-secondary">
            Customer not found.
          </p>
        ) : null}
      </SideDrawer>
    </>
  );
}
