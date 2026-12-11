import "server-only";

import { redirect } from "next/navigation";
import { getCurrentAppUser } from "@/lib/appUsers";
import { canSeeScopeApp, type ScopeActor } from "@/lib/scopeAccess";

export async function requireScopeActor(): Promise<ScopeActor> {
  const user = await getCurrentAppUser();
  if (!user) redirect("/login");
  const actor: ScopeActor = {
    id: user.id,
    role: user.role,
    appKeys: user.appKeys,
  };
  if (!canSeeScopeApp(actor)) redirect("/access-denied");
  return actor;
}
