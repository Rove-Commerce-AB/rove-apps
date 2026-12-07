import type { AppUserRole } from "@/lib/peopleTypes";

export type InvoiceActor = {
  id: string;
  role: AppUserRole;
  appKeys: readonly string[];
};

export function isStaffInvoiceRole(role: AppUserRole): boolean {
  return role === "admin" || role === "member";
}

/** App chrome / Invoice nav. Staff only; never customer-role. */
export function canSeeInvoiceApp(actor: InvoiceActor): boolean {
  if (!isStaffInvoiceRole(actor.role)) return false;
  return actor.appKeys.includes("invoice");
}

export function canManageInvoice(actor: InvoiceActor): boolean {
  return canSeeInvoiceApp(actor);
}
