import { Suspense } from "react";
import { RadarHubspotReviewClient } from "@/components/radar/RadarHubspotReviewClient";
import { countRadarCompanies } from "@/lib/radar/companies";
import {
  countHubSpotReviewSuggestions,
  countHubSpotUnmatchedCompanies,
  listHubSpotUnmatchedCompanies,
} from "@/lib/radar/hubspotCrmSync";
import { requireRadarActor } from "@/lib/radarActor";

export const dynamic = "force-dynamic";

export default async function RadarHubspotReviewPage() {
  await requireRadarActor();
  const [rows, pendingCount, suggestionCount, inTargetCount] =
    await Promise.all([
      listHubSpotUnmatchedCompanies({
        status: "pending",
        limit: 500,
        withSuggestionsFirst: true,
      }),
      countHubSpotUnmatchedCompanies("pending"),
      countHubSpotReviewSuggestions(),
      countRadarCompanies(),
    ]);

  return (
    <Suspense fallback={null}>
      <RadarHubspotReviewClient
        rows={rows}
        pendingCount={pendingCount}
        suggestionCount={suggestionCount}
        inTargetCount={inTargetCount}
      />
    </Suspense>
  );
}
