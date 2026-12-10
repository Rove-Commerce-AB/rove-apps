import { Suspense } from "react";
import { RadarCompaniesClient } from "@/components/radar/RadarCompaniesClient";
import { listRadarAudiences } from "@/lib/radar/audiences";
import { listRadarCompanies } from "@/lib/radar/companies";
import { countHubSpotReviewSuggestions } from "@/lib/radar/hubspotCrmSync";
import { listRadarProspectLists } from "@/lib/radar/prospects";
import { requireRadarActor } from "@/lib/radarActor";

export const dynamic = "force-dynamic";

export default async function RadarCompaniesPage() {
  await requireRadarActor();
  const [companies, audiences, lists, hubspotReviewCount] = await Promise.all([
    listRadarCompanies({}),
    listRadarAudiences(),
    listRadarProspectLists(),
    countHubSpotReviewSuggestions(),
  ]);
  return (
    <Suspense fallback={null}>
      <RadarCompaniesClient
        companies={companies}
        audiences={audiences}
        lists={lists}
        hubspotReviewCount={hubspotReviewCount}
      />
    </Suspense>
  );
}
