import { ScopeCatalogsClient } from "@/components/scope/ScopeCatalogsClient";
import { listScopeCatalogs } from "@/lib/scope/catalogs";
import { requireScopeActor } from "@/lib/scopeActor";

export const dynamic = "force-dynamic";

export default async function ScopeCatalogsPage() {
  await requireScopeActor();
  const catalogs = await listScopeCatalogs();
  return <ScopeCatalogsClient catalogs={catalogs} />;
}
