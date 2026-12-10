import { RadarSearchClient } from "@/components/radar/RadarSearchClient";
import { countRadarCompanies } from "@/lib/radar/companies";
import { countHubSpotReviewSuggestions } from "@/lib/radar/hubspotCrmSync";
import { countScbDirectoryRows } from "@/lib/radar/scb/directorySearch";
import { requireRadarActor } from "@/lib/radarActor";

export const dynamic = "force-dynamic";

export default async function RadarSearchPage() {
  await requireRadarActor();
  const [directoryCount, inTargetCount, hubspotReviewCount] = await Promise.all(
    [
      countScbDirectoryRows(),
      countRadarCompanies(),
      countHubSpotReviewSuggestions(),
    ]
  );
  return (
    <RadarSearchClient
      initialDirectoryCount={directoryCount}
      inTargetCount={inTargetCount}
      hubspotReviewCount={hubspotReviewCount}
    />
  );
}
