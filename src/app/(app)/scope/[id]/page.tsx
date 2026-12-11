import { notFound } from "next/navigation";
import { ScopeWorkshopClient } from "@/components/scope/ScopeWorkshopClient";
import { fetchCustomers } from "@/lib/customersQueries";
import { getActiveFastprisPriceList } from "@/lib/scope/catalogs";
import {
  getScopeSession,
  listScopeSessionComponents,
  listScopeSessionDecisions,
} from "@/lib/scope/sessions";
import { requireScopeActor } from "@/lib/scopeActor";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function ScopeSessionPage({ params }: Props) {
  await requireScopeActor();
  const { id } = await params;
  const [session, decisions, components, priceList, customers] =
    await Promise.all([
      getScopeSession(id),
      listScopeSessionDecisions(id),
      listScopeSessionComponents(id),
      getActiveFastprisPriceList(),
      fetchCustomers(),
    ]);
  if (!session) notFound();
  return (
    <ScopeWorkshopClient
      session={session}
      decisions={decisions}
      components={components}
      priceList={priceList}
      customers={customers.map((c) => ({ id: c.id, name: c.name }))}
    />
  );
}
