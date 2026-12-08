import { Suspense } from "react";
import { RadarCompaniesClient } from "@/components/radar/RadarCompaniesClient";
import { listRadarAudiences } from "@/lib/radar/audiences";
import { listRadarCompanies } from "@/lib/radar/companies";
import { listRadarProspectLists } from "@/lib/radar/prospects";
import { requireRadarActor } from "@/lib/radarActor";

export const dynamic = "force-dynamic";

export default async function RadarCompaniesPage() {
  await requireRadarActor();
  const [companies, audiences, lists] = await Promise.all([
    listRadarCompanies({}),
    listRadarAudiences(),
    listRadarProspectLists(),
  ]);
  return (
    <Suspense fallback={null}>
      <RadarCompaniesClient
        companies={companies}
        audiences={audiences}
        lists={lists}
      />
    </Suspense>
  );
}
