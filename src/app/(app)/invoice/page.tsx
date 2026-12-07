import { redirect } from "next/navigation";
import { requireInvoiceActor } from "@/lib/invoiceActor";
import { ROUTES } from "@/lib/routes";

export const dynamic = "force-dynamic";

/** Default to previous calendar month (billing underlag). */
export default async function InvoiceIndexPage() {
  await requireInvoiceActor();
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const year = prev.getFullYear();
  const month = String(prev.getMonth() + 1).padStart(2, "0");
  redirect(`${ROUTES.invoice}/${year}/${month}`);
}
