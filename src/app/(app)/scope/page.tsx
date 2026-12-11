import { ScopeSessionsClient } from "@/components/scope/ScopeSessionsClient";
import { listScopeCatalogs } from "@/lib/scope/catalogs";
import { listScopeSessions } from "@/lib/scope/sessions";
import { requireScopeActor } from "@/lib/scopeActor";

export const dynamic = "force-dynamic";

export default async function ScopePage() {
  await requireScopeActor();
  const [sessions, catalogs] = await Promise.all([
    listScopeSessions(),
    listScopeCatalogs(),
  ]);
  return <ScopeSessionsClient sessions={sessions} catalogs={catalogs} />;
}
