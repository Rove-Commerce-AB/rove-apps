import { notFound } from "next/navigation";
import { InvoiceMonthClient } from "@/components/invoice/InvoiceMonthClient";
import { requireInvoiceActor } from "@/lib/invoiceActor";
import { getInvoiceMonthView } from "@/lib/invoice";
import { fetchCustomers } from "@/lib/customersQueries";
import { fetchCustomerRatesByCustomerIds } from "@/lib/customerRatesQueries";

export const dynamic = "force-dynamic";

type Params = Promise<{ year: string; month: string }>;

export default async function InvoiceMonthPage({
  params,
}: {
  params: Params;
}) {
  await requireInvoiceActor();
  const { year: yearRaw, month: monthRaw } = await params;
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    year < 2000 ||
    year > 3000
  ) {
    notFound();
  }

  const [view, customers] = await Promise.all([
    getInvoiceMonthView(year, month),
    fetchCustomers(),
  ]);

  const customerOptions = customers
    .filter((c) => c.is_active && !c.is_internal)
    .map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "sv"));

  const rateCustomerIds = [
    ...new Set([
      ...view.customers.map((c) => c.customerId),
      ...customerOptions.map((c) => c.id),
    ]),
  ];
  const rates = await fetchCustomerRatesByCustomerIds(rateCustomerIds);
  const customerRoles = rates.map((r) => ({
    customerId: r.customer_id,
    id: r.id,
    name: r.display_name,
    rate: r.rate_per_hour,
    currency: r.currency,
  }));

  return (
    <InvoiceMonthClient
      initialView={view}
      customers={customerOptions}
      customerRoles={customerRoles}
    />
  );
}
