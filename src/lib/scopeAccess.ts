import type { AppUserRole } from "@/lib/peopleTypes";

export type ScopeActor = {
  id: string;
  role: AppUserRole;
  appKeys: readonly string[];
};

export function isStaffScopeRole(role: AppUserRole): boolean {
  return role === "admin" || role === "member";
}

/** App chrome / Scope nav. Staff only — sales workshops, not customer login. */
export function canSeeScopeApp(actor: ScopeActor): boolean {
  if (!isStaffScopeRole(actor.role)) return false;
  return actor.appKeys.includes("scope");
}

export function canManageScope(actor: ScopeActor): boolean {
  return canSeeScopeApp(actor);
}
