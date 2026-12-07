import "server-only";

import { redirect } from "next/navigation";
import { getCurrentAppUser } from "@/lib/appUsers";
import { canSeeInvoiceApp, type InvoiceActor } from "@/lib/invoiceAccess";

export async function requireInvoiceActor(): Promise<InvoiceActor> {
  const user = await getCurrentAppUser();
  if (!user) redirect("/login");
  const actor: InvoiceActor = {
    id: user.id,
    role: user.role,
    appKeys: user.appKeys,
  };
  if (!canSeeInvoiceApp(actor)) redirect("/access-denied");
  return actor;
}
